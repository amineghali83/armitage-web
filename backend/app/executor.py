"""
Centralized execution mode helper.

Supports running tools either locally (e.g., inside Kali Linux)
or remotely via SSH (e.g., Windows host connecting to a Kali VM).

EXECUTION_MODE values:
  - "local" : run commands directly on the backend host
  - "ssh"   : run commands remotely via SSH using SSH_HOST / SSH_USER / SSH_PASS
  - "auto"  : use local mode on Linux, ssh mode otherwise
"""
import os
import platform


def get_execution_mode() -> str:
    """Return configured execution mode: 'local', 'ssh', or 'auto'."""
    mode = os.environ.get("EXECUTION_MODE", "").strip().lower()
    if mode in ("local", "ssh", "auto"):
        return mode
    # Backward compatibility with legacy SSH_ENABLE_SCAN flag
    if os.environ.get("SSH_ENABLE_SCAN", "false").lower() == "true":
        return "ssh"
    return "local"


def is_remote_mode(force_ssh: bool = False) -> bool:
    """Return True if commands should execute remotely via SSH."""
    if force_ssh:
        return True
    mode = get_execution_mode()
    if mode == "ssh":
        return True
    if mode == "auto":
        return platform.system().lower() != "linux"
    return False


def resolve_ssh_credentials(
    ssh_host: str = "",
    ssh_user: str = "",
    ssh_pass: str = "",
) -> tuple[str, str, str]:
    """Resolve SSH credentials from explicit args or environment settings."""
    return (
        ssh_host or os.environ.get("SSH_HOST", ""),
        ssh_user or os.environ.get("SSH_USER", ""),
        ssh_pass or os.environ.get("SSH_PASS", ""),
    )
