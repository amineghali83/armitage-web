from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session
from .database import get_db
from .auth import get_current_user, require_admin
from .audit import write_audit_log
import logging
import os
import subprocess
import importlib
import sys

logger = logging.getLogger(__name__)

router = APIRouter()

# Path to .env relative to backend root
ENV_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), ".env")


class Settings(BaseModel):
    MSF_RPC_HOST: str
    MSF_RPC_PORT: int
    MSF_RPC_USER: str
    MSF_RPC_PASS: str
    MSF_RPC_SSL: bool
    EXECUTION_MODE: str = "local"
    SSH_HOST: str
    SSH_USER: str
    SSH_PASS: str
    SSH_ENABLE_SCAN: bool
    DEFAULT_HANDLER_PAYLOAD: str = "windows/meterpreter/reverse_tcp"
    DEFAULT_HANDLER_LHOST: str = "0.0.0.0"
    DEFAULT_HANDLER_LPORT: int = 4444


def read_env() -> dict:
    """Parse .env file into a dict."""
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


def write_env(env: dict):
    """Write dict back to .env file."""
    lines = [f"{k}={v}" for k, v in env.items()]
    with open(ENV_PATH, "w") as f:
        f.write("\n".join(lines) + "\n")


def reload_msf_client():
    """Reconnect the shared msf_client singleton using current os.environ values."""
    from .msf_client import msf_client

    try:
        msf_client.close()
        msf_client.connect()
    except Exception as e:
        logger.warning(f"MSF auto-connect after reload failed: {e}")

    return msf_client


@router.get("", response_model=Settings)
def get_settings(current_user=Depends(require_admin)):
    env = read_env()
    return {
        "MSF_RPC_HOST": env.get("MSF_RPC_HOST", "127.0.0.1"),
        "MSF_RPC_PORT": int(env.get("MSF_RPC_PORT", "55553")),
        "MSF_RPC_USER": env.get("MSF_RPC_USER", ""),
        "MSF_RPC_PASS": env.get("MSF_RPC_PASS", ""),
        "MSF_RPC_SSL": env.get("MSF_RPC_SSL", "false").lower() == "true",
        "EXECUTION_MODE": env.get("EXECUTION_MODE", "ssh" if env.get("SSH_ENABLE_SCAN", "false").lower() == "true" else "local"),
        "SSH_HOST": env.get("SSH_HOST", ""),
        "SSH_USER": env.get("SSH_USER", ""),
        "SSH_PASS": env.get("SSH_PASS", ""),
        "SSH_ENABLE_SCAN": env.get("SSH_ENABLE_SCAN", "false").lower() == "true",
        "DEFAULT_HANDLER_PAYLOAD": env.get("DEFAULT_HANDLER_PAYLOAD", "windows/meterpreter/reverse_tcp"),
        "DEFAULT_HANDLER_LHOST": env.get("DEFAULT_HANDLER_LHOST", "0.0.0.0"),
        "DEFAULT_HANDLER_LPORT": int(env.get("DEFAULT_HANDLER_LPORT", "4444")),
    }


@router.post("")
def save_settings(
    settings: Settings,
    current_user=Depends(require_admin),
    db: Session = Depends(get_db),
):
    env = read_env()
    env["MSF_RPC_HOST"] = settings.MSF_RPC_HOST
    env["MSF_RPC_PORT"] = str(settings.MSF_RPC_PORT)
    env["MSF_RPC_USER"] = settings.MSF_RPC_USER
    env["MSF_RPC_PASS"] = settings.MSF_RPC_PASS
    env["MSF_RPC_SSL"] = "true" if settings.MSF_RPC_SSL else "false"
    mode = settings.EXECUTION_MODE.strip().lower()
    if mode not in ("local", "ssh", "auto"):
        mode = "local"
    env["EXECUTION_MODE"] = mode
    env["SSH_HOST"] = settings.SSH_HOST
    env["SSH_USER"] = settings.SSH_USER
    env["SSH_PASS"] = settings.SSH_PASS
    env["SSH_ENABLE_SCAN"] = "true" if settings.SSH_ENABLE_SCAN else "false"
    env["DEFAULT_HANDLER_PAYLOAD"] = settings.DEFAULT_HANDLER_PAYLOAD
    env["DEFAULT_HANDLER_LHOST"] = settings.DEFAULT_HANDLER_LHOST
    env["DEFAULT_HANDLER_LPORT"] = str(settings.DEFAULT_HANDLER_LPORT)

    write_env(env)

    # Also update os.environ so re-imported msf_client picks up new values
    os.environ["MSF_RPC_HOST"] = settings.MSF_RPC_HOST
    os.environ["MSF_RPC_PORT"] = str(settings.MSF_RPC_PORT)
    os.environ["MSF_RPC_USER"] = settings.MSF_RPC_USER
    os.environ["MSF_RPC_PASS"] = settings.MSF_RPC_PASS
    os.environ["MSF_RPC_SSL"] = "true" if settings.MSF_RPC_SSL else "false"
    os.environ["EXECUTION_MODE"] = mode
    os.environ["SSH_HOST"] = settings.SSH_HOST
    os.environ["SSH_USER"] = settings.SSH_USER
    os.environ["SSH_PASS"] = settings.SSH_PASS
    os.environ["SSH_ENABLE_SCAN"] = "true" if settings.SSH_ENABLE_SCAN else "false"
    os.environ["DEFAULT_HANDLER_PAYLOAD"] = settings.DEFAULT_HANDLER_PAYLOAD
    os.environ["DEFAULT_HANDLER_LHOST"] = settings.DEFAULT_HANDLER_LHOST
    os.environ["DEFAULT_HANDLER_LPORT"] = str(settings.DEFAULT_HANDLER_LPORT)

    # Reload msf_client so connection uses new values immediately
    try:
        reload_msf_client()
    except Exception as e:
        write_audit_log(
            action="msf_reload_error",
            user_id=current_user.id,
            details=str(e),
        )
        raise HTTPException(status_code=500, detail=f"Settings saved but MSF reload failed: {e}")

    write_audit_log(
        action="settings_updated",
        user_id=current_user.id,
        details=f"MSF RPC host={settings.MSF_RPC_HOST}:{settings.MSF_RPC_PORT}",
    )
    return {"message": "Settings saved and MSF client reloaded"}


@router.post("/test-msf")
def test_msf_connection(
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Test MSF RPC connection using current env settings."""
    try:
        # Force reload to pick up any .env changes
        reload_msf_client()
        from .msf_client import msf_client

        if msf_client.is_connected():
            version = msf_client.get_version()
            write_audit_log(
                action="msf_connection_test",
                user_id=current_user.id,
                details=f"Connected, version={version}",
            )
            return {"connected": True, "version": version}
        else:
            write_audit_log(
                action="msf_connection_test",
                user_id=current_user.id,
                details="Not connected",
            )
            return {"connected": False, "error": "MSF RPC client not connected"}
    except Exception as e:
        write_audit_log(
            action="msf_connection_test_error",
            user_id=current_user.id,
            details=str(e),
        )
        return {"connected": False, "error": str(e)}


@router.post("/test-ssh")
def test_ssh_connection(
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Test SSH connection to the Kali VM using current env settings."""
    env = read_env()
    ssh_host = env.get("SSH_HOST", "")
    ssh_user = env.get("SSH_USER", "")
    ssh_pass = env.get("SSH_PASS", "")
    ssh_enable_scan = env.get("SSH_ENABLE_SCAN", "false").lower() == "true"

    if not ssh_host or not ssh_user:
        return {"connected": False, "error": "SSH host and user are required"}

    try:
        # Use paramiko for non-interactive SSH (no shell prompts)
        import paramiko

        client = paramiko.SSHClient()
        client.set_missing_host_key_policy(paramiko.AutoAddPolicy())

        connect_kwargs = {
            "hostname": ssh_host,
            "username": ssh_user,
            "timeout": 10,
            "allow_agent": False,
            "look_for_keys": False,
        }

        if ssh_pass:
            connect_kwargs["password"] = ssh_pass

        client.connect(**connect_kwargs)
        stdin, stdout, stderr = client.exec_command("echo 'SSH_OK'", timeout=10)
        output = stdout.read().decode().strip()
        client.close()

        if "SSH_OK" in output:
            write_audit_log(
                action="ssh_connection_test",
                user_id=current_user.id,
                details=f"SSH connected to {ssh_host}",
            )
            return {"connected": True, "message": f"SSH connection to {ssh_host} successful"}
        else:
            write_audit_log(
                action="ssh_connection_test_error",
                user_id=current_user.id,
                details=f"SSH test failed: {output}",
            )
            return {"connected": False, "error": output or "SSH test failed"}

    except ImportError:
        write_audit_log(action="ssh_paramiko_missing", user_id=current_user.id, details="paramiko not installed")
        return {"connected": False, "error": "paramiko library not installed. Run: pip install paramiko"}
    except Exception as e:
        write_audit_log(action="ssh_connection_test_error", user_id=current_user.id, details=str(e))
        return {"connected": False, "error": str(e)}
