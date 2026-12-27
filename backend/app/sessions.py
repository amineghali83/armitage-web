import asyncio
from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
from .database import get_db, SessionLocal
from .auth import get_current_user, get_user_from_token
from .audit import write_audit_log
from .msf_client import msf_client

router = APIRouter()


class SessionCommand(BaseModel):
    command: str


@router.get("")
def list_sessions(current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        sessions = msf_client.session_list()
        # Automatically sync active session hosts into the Targets table
        if isinstance(sessions, dict) and sessions:
            from .models import Target
            db = SessionLocal()
            try:
                changed = False
                for sid, info in sessions.items():
                    if not isinstance(info, dict):
                        continue
                    host = (
                        info.get("session_host")
                        or info.get("target_host")
                        or (str(info.get("tunnel_peer", "")).split(":")[0] or None)
                    )
                    if not host:
                        continue
                    existing = db.query(Target).filter(Target.host == host).first()
                    platform = str(info.get("platform", "") or "")
                    if not existing:
                        db.add(Target(
                            host=host,
                            status="compromised",
                            tags="active-session",
                            os_info=platform,
                        ))
                        changed = True
                    else:
                        if existing.status != "compromised":
                            existing.status = "compromised"
                            changed = True
                        if platform and not existing.os_info:
                            existing.os_info = platform
                            changed = True
                if changed:
                    db.commit()
            finally:
                db.close()
        write_audit_log(action="msf_list_sessions", user_id=current_user.id, details=str(len(sessions)))
        return {"sessions": sessions}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{session_id}/command")
def session_command(session_id: str, payload: SessionCommand, current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        cmd = payload.command if payload.command.endswith("\n") else payload.command + "\n"
        output = msf_client.session_run(session_id, cmd)
        write_audit_log(action="msf_session_cmd", target=session_id, user_id=current_user.id, details=payload.command)
        return {"session_id": session_id, "output": output or ""}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{session_id}/stop")
def stop_session(session_id: str, current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        res = msf_client._client.call("session.stop", str(session_id))
        write_audit_log(action="msf_session_stop", target=session_id, user_id=current_user.id)
        return {"session_id": session_id, "stopped": True, "result": res}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.websocket("/ws/{session_id}")
async def ws_session(websocket: WebSocket, session_id: str):
    token = websocket.query_params.get("token", "")
    db = SessionLocal()
    try:
        user = get_user_from_token(token, db)
    finally:
        db.close()
    if not user:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return
    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_text()
            msf_client.session_write(session_id, data)
            # Wait briefly for MSF to execute the command and produce output
            output_chunks = []
            for _ in range(10):
                await asyncio.sleep(0.3)
                chunk = msf_client.session_read(session_id)
                if chunk:
                    output_chunks.append(chunk)
                elif output_chunks:
                    # Stop once we've received output and the buffer is drained
                    break
            await websocket.send_text("".join(output_chunks))
    except WebSocketDisconnect:
        write_audit_log(action="msf_ws_disconnect", details=session_id)
    except Exception as e:
        await websocket.send_text(f"Error: {str(e)}")
        await websocket.close()
