from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status
import paramiko
import asyncio
import os
from .auth import get_user_from_token
from .database import SessionLocal
from .audit import write_audit_log

router = APIRouter()

ENV_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")


def read_env_ssh():
    env = {}
    if not os.path.exists(ENV_PATH):
        return env
    with open(ENV_PATH, "r") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, value = line.split("=", 1)
                env[key.strip()] = value.strip()
    return env


@router.websocket("/ws/{host}")
async def ws_terminal(websocket: WebSocket, host: str = "localhost"):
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
    env = read_env_ssh()
    ssh_host = env.get("SSH_HOST", host or "localhost")
    ssh_user = env.get("SSH_USER", "kali")
    ssh_pass = env.get("SSH_PASS", "")
    client = None
    channel = None
    loop = asyncio.get_event_loop()

    try:
        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

        # Run blocking connect in thread executor
        await loop.run_in_executor(
            None,
            lambda: client.connect(ssh_host, port=22, username=ssh_user, password=ssh_pass, timeout=10)
        )

        channel = client.invoke_shell()
        channel.settimeout(0.5)
        write_audit_log(action="terminal_connect", target=ssh_host)

        async def read_loop():
            while True:
                try:
                    if channel.recv_ready():
                        data = channel.recv(4096)
                        if data:
                            await websocket.send_text(data.decode(errors="ignore"))
                    await asyncio.sleep(0.1)
                except Exception:
                    break

        read_task = asyncio.create_task(read_loop())

        try:
            while True:
                data = await websocket.receive_text()
                if channel and channel.send_ready():
                    channel.send(data)
                    write_audit_log(action="terminal_input", target=ssh_host, details=data[:100])
        except WebSocketDisconnect:
            write_audit_log(action="terminal_disconnect", target=ssh_host)
        finally:
            read_task.cancel()
    except Exception as e:
        try:
            await websocket.send_text(f"Error: {str(e)}")
        except Exception:
            pass
    finally:
        if channel:
            try:
                channel.close()
            except Exception:
                pass
        if client:
            try:
                client.close()
            except Exception:
                pass
