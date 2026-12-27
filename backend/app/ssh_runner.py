from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
import paramiko
import socket
from .auth import get_current_user
from .audit import write_audit_log

router = APIRouter()


class SSHCommand(BaseModel):
    host: str
    port: int = 22
    username: str
    password: str
    command: str


@router.post("/run")
def run_ssh_command(payload: SSHCommand, current_user=Depends(get_current_user)):
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    try:
        client.connect(
            payload.host,
            port=payload.port,
            username=payload.username,
            password=payload.password,
            timeout=10,
        )
        stdin, stdout, stderr = client.exec_command(payload.command, timeout=30)
        output = stdout.read().decode()
        error = stderr.read().decode()
        write_audit_log(
            action="ssh_command",
            target=payload.host,
            user_id=current_user.id,
            details=f"cmd: {payload.command}",
        )
        return {"stdout": output, "stderr": error}
    except socket.timeout:
        write_audit_log(action="ssh_timeout", target=payload.host, user_id=current_user.id)
        raise HTTPException(status_code=504, detail="SSH timeout")
    except Exception as e:
        write_audit_log(action="ssh_error", target=payload.host, user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        client.close()
