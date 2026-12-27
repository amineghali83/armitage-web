import os
import logging
from dotenv import load_dotenv
load_dotenv()

_verbose = os.getenv("BACKEND_VERBOSE", "false").lower() == "true"
logging.basicConfig(
    level=logging.INFO if _verbose else logging.ERROR,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
)

from fastapi import FastAPI, Depends, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
import os

from .database import Base, engine
from .audit import write_audit_log
from .auth import get_current_user
from . import auth
from . import targets, ssh_runner, scanner, terminal, reports, modules, exploits, sessions, settings, jobs, payloads
from .msf_client import msf_client as msf_rpc_client

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Armitage-like Security Orchestration")

allowed_origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:3000").split(",")
    if o.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth")
app.include_router(targets.router, prefix="/targets")
app.include_router(ssh_runner.router, prefix="/ssh")
app.include_router(scanner.router, prefix="/scan")
app.include_router(terminal.router, prefix="/terminal")
app.include_router(reports.router, prefix="/reports")
app.include_router(modules.router, prefix="/msf/modules")
app.include_router(exploits.router, prefix="/msf/exploits")
app.include_router(sessions.router, prefix="/msf/sessions")
app.include_router(jobs.router, prefix="/msf/jobs")
app.include_router(settings.router, prefix="/settings")
app.include_router(payloads.router, prefix="/msf/payloads")


@app.on_event("startup")
def startup():
    import threading
    def _init_msf():
        if msf_rpc_client.connect():
            ensure_default_handler()
    threading.Thread(target=_init_msf, daemon=True).start()


def ensure_default_handler():
    """Ensure a background 'Exploit: multi/handler' listener job is running."""
    logger = logging.getLogger(__name__)
    try:
        jobs_list = msf_rpc_client.job_list()
        has_handler = any(
            "multi/handler" in str(j.get("name", "")).lower()
            for j in jobs_list
            if isinstance(j, dict)
        )
        if has_handler:
            logger.info("Startup check: 'Exploit: multi/handler' job already running.")
            return

        payload = os.getenv("DEFAULT_HANDLER_PAYLOAD", "windows/meterpreter/reverse_tcp")
        lhost = os.getenv("DEFAULT_HANDLER_LHOST", "0.0.0.0")
        lport = int(os.getenv("DEFAULT_HANDLER_LPORT", "4444"))
        logger.info(
            f"No 'Exploit: multi/handler' job found. Starting one (payload={payload}, LHOST={lhost}, LPORT={lport})..."
        )
        res = msf_rpc_client.module_execute(
            "exploits",
            "multi/handler",
            {"LHOST": lhost, "LPORT": lport, "ExitOnSession": False},
            payload=payload,
        )
        logger.info(f"Default multi/handler startup result: {res!r}")

        if not isinstance(res, dict) or res.get("error") or res.get("job_id") is None:
            logger.warning("module_execute did not return a job_id for multi/handler; trying console fallback...")
            console_res = msf_rpc_client.module_execute_console(
                "exploits",
                "multi/handler",
                {"LHOST": lhost, "LPORT": lport, "ExitOnSession": "false"},
                payload=payload,
                timeout=15,
            )
            logger.info(f"Default multi/handler console fallback result: {console_res!r}")
    except Exception as e:
        logger.warning(f"Could not ensure default multi/handler job on startup: {e}")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/audit/logs")
def get_audit_logs(limit: int = 200, current_user=Depends(get_current_user)):
    from .database import SessionLocal
    from .models import AuditLog
    db = SessionLocal()
    try:
        rows = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit).all()
        return {
            "logs": [
                {
                    "id": r.id,
                    "user_id": r.user_id,
                    "action": r.action,
                    "target": r.target,
                    "details": r.details,
                    "created_at": str(r.created_at),
                }
                for r in rows
            ]
        }
    finally:
        db.close()


@app.get("/msf/version")
def msf_version(current_user=Depends(get_current_user)):
    try:
        version = msf_rpc_client.get_version()
        return {"version": version}
    except Exception as e:
        write_audit_log(action="msf_version_error", details=str(e), user_id=current_user.id)
        return JSONResponse(status_code=503, content={"error": "MSF RPC unavailable", "detail": str(e)})


@app.get("/msf/modules/search")
def search_modules(q: str, current_user=Depends(get_current_user)):
    """Search Metasploit modules by service name (advanced: name + description)."""
    try:
        results = msf_rpc_client.search_modules(q)
        return {"query": q, "results": results, "count": len(results)}
    except Exception as e:
        write_audit_log(action="msf_search_error", details=str(e), user_id=current_user.id)
        return JSONResponse(status_code=500, content={"error": str(e)})


_console_id = None


@app.post("/msf/console/exec")
def msf_console_exec(payload: dict, current_user=Depends(get_current_user)):
    """Execute a raw msfconsole command via Metasploit RPC console API."""
    global _console_id
    cmd = (payload.get("command") or "").strip()
    if not msf_rpc_client.is_connected():
        return JSONResponse(status_code=503, content={"detail": "MSF RPC unavailable"})
    try:
        if _console_id is None:
            created = msf_rpc_client._client.call("console.create")
            _console_id = str(created.get("id")) if isinstance(created, dict) else "0"
        if cmd:
            msf_rpc_client._client.call("console.write", _console_id, cmd + "\n")
        import time
        time.sleep(0.6)
        read_res = msf_rpc_client._client.call("console.read", _console_id)
        data = read_res.get("data", "") if isinstance(read_res, dict) else str(read_res)
        prompt = read_res.get("prompt", "msf6 > ") if isinstance(read_res, dict) else "msf6 > "
        write_audit_log(action="msf_console_exec", details=cmd, user_id=current_user.id)
        return {"console_id": _console_id, "output": data, "prompt": prompt}
    except Exception as e:
        _console_id = None
        return JSONResponse(status_code=500, content={"detail": str(e)})
