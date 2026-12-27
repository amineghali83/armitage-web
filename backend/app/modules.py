import logging
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from .database import get_db
from .auth import get_current_user
from .audit import write_audit_log
from .msf_client import (
    msf_client,
    list_modules as _list_modules,
    get_module_details as _get_module_details,
    get_module_options as _get_module_options,
)
from .jobs import register_job

logger = logging.getLogger(__name__)
router = APIRouter()


@router.get("")
def list_modules(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        modules = _list_modules()
        write_audit_log(
            action="msf_list_modules",
            user_id=current_user.id,
            details=f"Retrieved {len(modules)} modules",
        )
        return {"modules": modules}
    except Exception as e:
        write_audit_log(action="msf_list_modules_error", user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{module_type}/{module_name:path}/details")
def get_module_details(
    module_type: str,
    module_name: str,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        details = _get_module_details(module_type, module_name)
        write_audit_log(
            action="msf_module_details",
            user_id=current_user.id,
            details=f"{module_type}/{module_name}",
        )
        return details
    except Exception as e:
        write_audit_log(action="msf_module_details_error", user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/{module_type}/{module_name:path}/execute")
def execute_module(
    module_type: str,
    module_name: str,
    payload: dict,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        options = payload.get("options", {})
        logger.info(f"Executing module {module_type}/{module_name} with raw options: {options}")

        # Pass options as-is; msf_client.module_execute handles type-aware conversion
        # based on each option's declared MSF type (boolean, integer, float, string)
        result = msf_client.execute_module(module_type, module_name, options)
        job_id = result.get("result", {}).get("job_id") if isinstance(result.get("result"), dict) else None
        if job_id:
            register_job(str(job_id), f"{module_type}/{module_name}", payload.get("target_host", ""))
        write_audit_log(
            action="msf_execute_module",
            user_id=current_user.id,
            details=f"{module_type}/{module_name}",
        )
        return result
    except Exception as e:
        write_audit_log(action="msf_execute_module_error", user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/scanner-modules/{service_name}")
def scanner_modules_by_service(
    service_name: str,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get Metasploit scanner modules related to a specific service name."""
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        all_modules = _list_modules()
        service_lower = service_name.lower()
        # Filter auxiliary scanner modules that match the service name
        matching = []
        for m in all_modules:
            mtype = m.get("type", "")
            name = str(m.get("name", "")).lower()
            # Only auxiliary/scanner/* modules
            if mtype != "auxiliary":
                continue
            if not name.startswith("scanner/"):
                continue
            if service_lower in name:
                matching.append(m)
        write_audit_log(
            action="msf_scanner_modules_by_service",
            user_id=current_user.id,
            details=f"service={service_name}, found={len(matching)}",
        )
        return {"service": service_name, "modules": matching}
    except Exception as e:
        write_audit_log(
            action="msf_scanner_modules_by_service_error",
            user_id=current_user.id,
            details=str(e),
        )
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{module_type}/{module_name:path}/options")
def get_module_options(
    module_type: str,
    module_name: str,
    current_user=Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        options = _get_module_options(module_type, module_name)
        return {"options": options}
    except Exception as e:
        write_audit_log(action="msf_module_options_error", user_id=current_user.id, details=str(e))
        raise HTTPException(status_code=500, detail=str(e))
