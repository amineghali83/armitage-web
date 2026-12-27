from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect, status
from pydantic import BaseModel
import asyncio
import subprocess
import shutil
import shlex
import os
try:
    import paramiko
except ImportError:
    paramiko = None
from sqlalchemy.orm import Session
from .database import get_db, SessionLocal
from .models import Scan, Target, Service
from .auth import get_current_user, get_user_from_token
from .audit import write_audit_log
from .executor import is_remote_mode, resolve_ssh_credentials
import re

router = APIRouter()


class ScanRequest(BaseModel):
    target: str
    arguments: str = "-sV"
    via_ssh: bool = False
    ssh_host: str = ""
    ssh_user: str = ""
    ssh_pass: str = ""


def _resolve_ssh_credentials(payload: ScanRequest) -> tuple[str, str, str]:
    """Resolve SSH credentials from payload or env settings."""
    return resolve_ssh_credentials(payload.ssh_host, payload.ssh_user, payload.ssh_pass)


def _parse_and_save_services(db: Session, target_obj: Target, nmap_output: str):
    """Parse open ports/services from Nmap text output and persist them on the target."""
    if not target_obj or not nmap_output:
        return
    # Replace previous services for this target
    db.query(Service).filter(Service.target_id == target_obj.id).delete()
    for line in nmap_output.splitlines():
        m = re.match(r"^\s*(\d+)/(\w+)\s+(\w+)\s+(\S+)(?:\s+(.*))?$", line)
        if m:
            port, proto, state, svc, ver = m.groups()
            db.add(Service(
                target_id=target_obj.id,
                port=int(port),
                protocol=proto,
                state=state,
                service_name=svc or "",
                version=(ver or "").strip(),
            ))
    target_obj.status = "scanned"
    db.commit()


@router.post("/run")
def run_scan(payload: ScanRequest, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    target_obj = db.query(Target).filter(Target.host == payload.target).first()

    use_ssh = is_remote_mode(force_ssh=payload.via_ssh)
    try:
        if use_ssh:
            ssh_host, ssh_user, ssh_pass = _resolve_ssh_credentials(payload)
            if not ssh_host or not ssh_user:
                raise HTTPException(status_code=400, detail="SSH host and user are required")

            if paramiko:
                client = paramiko.SSHClient()
                client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
                client.connect(
                    hostname=ssh_host,
                    username=ssh_user,
                    password=ssh_pass or None,
                    timeout=10,
                    look_for_keys=False,
                    allow_agent=False,
                )
                safe_args = " ".join(shlex.quote(a) for a in shlex.split(payload.arguments))
                safe_target = shlex.quote(payload.target)
                stdin, stdout, stderr = client.exec_command(
                    f"nmap {safe_args} {safe_target}",
                    timeout=120,
                )
                stdout_text = stdout.read().decode("utf-8", errors="replace")
                stderr_text = stderr.read().decode("utf-8", errors="replace")
                client.close()

                class _Result:
                    pass

                result = _Result()
                result.stdout = stdout_text
                result.stderr = stderr_text
                result.returncode = 0
            else:
                raise HTTPException(
                    status_code=500,
                    detail="paramiko not installed. Run: pip install paramiko",
                )
        else:
            if not shutil.which("nmap"):
                raise HTTPException(status_code=501, detail="nmap not installed on backend host")
            result = subprocess.run(
                ["nmap", *shlex.split(payload.arguments), payload.target],
                capture_output=True,
                text=True,
                timeout=120,
            )
        scan = Scan(
            target_id=target_obj.id if target_obj else None,
            scan_type="nmap",
            status="completed",
            result=result.stdout + "\n---STDERR---\n" + result.stderr,
        )
        db.add(scan)
        db.commit()
        if target_obj:
            _parse_and_save_services(db, target_obj, result.stdout)
        write_audit_log(
            action="nmap_scan",
            target=payload.target,
            user_id=current_user.id,
            details=f"args: {payload.arguments}",
        )
        return {"stdout": result.stdout, "stderr": result.stderr, "returncode": result.returncode}
    except subprocess.TimeoutExpired:
        write_audit_log(action="scan_timeout", target=payload.target, user_id=current_user.id)
        raise HTTPException(status_code=504, detail="Scan timeout")
    except Exception as e:
        write_audit_log(action="scan_error", target=payload.target, user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))


@router.websocket("/ws")
async def ws_scan(websocket: WebSocket):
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
        data = await websocket.receive_json()
        payload = ScanRequest(**data)
        target_str = payload.target.strip()
        if not target_str:
            await websocket.send_json({"type": "error", "message": "Target is required"})
            await websocket.close()
            return

        use_ssh = is_remote_mode(force_ssh=payload.via_ssh)

        stdout_lines = []
        stderr_lines = []
        returncode = 0

        if use_ssh:
            ssh_host, ssh_user, ssh_pass = _resolve_ssh_credentials(payload)
            if not ssh_host or not ssh_user:
                await websocket.send_json({"type": "error", "message": "SSH host and user are required"})
                await websocket.close()
                return
            if not paramiko:
                await websocket.send_json({"type": "error", "message": "paramiko not installed on backend"})
                await websocket.close()
                return

            safe_args = " ".join(shlex.quote(a) for a in shlex.split(payload.arguments))
            safe_target = shlex.quote(target_str)
            cmd = f"nmap {safe_args} {safe_target}"
            await websocket.send_json({"type": "output", "line": f"[*] Running remotely on {ssh_host}: {cmd}\n"})

            client = paramiko.SSHClient()
            client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
            await asyncio.to_thread(
                client.connect,
                hostname=ssh_host,
                username=ssh_user,
                password=ssh_pass or None,
                timeout=10,
                look_for_keys=False,
                allow_agent=False,
            )
            try:
                transport = client.get_transport()
                channel = transport.open_session()
                channel.set_combine_stderr(False)
                channel.exec_command(cmd)
                while True:
                    had_data = False
                    if channel.recv_ready():
                        chunk = channel.recv(4096).decode("utf-8", errors="replace")
                        if chunk:
                            stdout_lines.append(chunk)
                            await websocket.send_json({"type": "output", "line": chunk})
                            had_data = True
                    if channel.recv_stderr_ready():
                        chunk = channel.recv_stderr(4096).decode("utf-8", errors="replace")
                        if chunk:
                            stderr_lines.append(chunk)
                            await websocket.send_json({"type": "output", "line": chunk})
                            had_data = True
                    if channel.exit_status_ready() and not channel.recv_ready() and not channel.recv_stderr_ready():
                        returncode = channel.recv_exit_status()
                        break
                    if not had_data:
                        await asyncio.sleep(0.1)
            finally:
                client.close()
        else:
            if not shutil.which("nmap"):
                await websocket.send_json({"type": "error", "message": "nmap not installed on backend host"})
                await websocket.close()
                return
            cmd_list = ["nmap", *shlex.split(payload.arguments), target_str]
            await websocket.send_json({"type": "output", "line": f"[*] Running locally: {' '.join(cmd_list)}\n"})
            proc = subprocess.Popen(
                cmd_list,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
                bufsize=1,
            )
            while True:
                line = await asyncio.to_thread(proc.stdout.readline)
                if line:
                    stdout_lines.append(line)
                    await websocket.send_json({"type": "output", "line": line})
                elif proc.poll() is not None:
                    returncode = proc.returncode
                    break

        full_stdout = "".join(stdout_lines)
        full_stderr = "".join(stderr_lines)

        db = SessionLocal()
        try:
            target_obj = db.query(Target).filter(Target.host == target_str).first()
            scan = Scan(
                target_id=target_obj.id if target_obj else None,
                scan_type="nmap",
                status="completed",
                result=full_stdout + ("\n---STDERR---\n" + full_stderr if full_stderr else ""),
            )
            db.add(scan)
            db.commit()
            db.refresh(scan)
            if target_obj:
                _parse_and_save_services(db, target_obj, full_stdout)
            write_audit_log(
                action="nmap_scan",
                target=target_str,
                user_id=user.id,
                details=f"args: {payload.arguments}",
            )
            scan_id = scan.id
        finally:
            db.close()

        await websocket.send_json({"type": "done", "returncode": returncode, "scan_id": scan_id})
    except WebSocketDisconnect:
        pass
    except Exception as e:
        try:
            await websocket.send_json({"type": "error", "message": str(e)})
        except Exception:
            pass
    finally:
        try:
            await websocket.close()
        except Exception:
            pass


@router.get("/results")
def list_scans(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    scans = db.query(Scan).order_by(Scan.started_at.desc()).all()
    return {"scans": [
        {
            "id": s.id,
            "target": s.target.host if s.target else "unknown",
            "scan_type": s.scan_type,
            "status": s.status,
            "result": s.result,
            "started_at": str(s.started_at),
        }
        for s in scans
    ]}


@router.delete("/results")
def clear_all_scans(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    count = db.query(Scan).delete()
    db.commit()
    write_audit_log(action="scan_clear_all", user_id=current_user.id, details=f"Deleted {count} scans")
    return {"deleted": count}


@router.delete("/results/{scan_id}")
def delete_scan(scan_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    scan = db.query(Scan).filter(Scan.id == scan_id).first()
    if not scan:
        raise HTTPException(status_code=404, detail="Scan not found")
    db.delete(scan)
    db.commit()
    write_audit_log(action="scan_delete", user_id=current_user.id, details=f"scan_id={scan_id}")
    return {"deleted": scan_id}
