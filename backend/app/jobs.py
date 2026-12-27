import json
import os
from datetime import datetime, timezone
from typing import Dict
from fastapi import APIRouter, Depends, HTTPException
from .auth import get_current_user
from .msf_client import msf_client

router = APIRouter()

# Persistent local job history store (jobs disappear from MSF once completed)
_HISTORY_FILE = os.path.join(os.path.dirname(os.path.dirname(__file__)), "logs", "job_history.json")


def _load_history() -> Dict[str, dict]:
    try:
        if os.path.exists(_HISTORY_FILE):
            with open(_HISTORY_FILE, "r", encoding="utf-8") as f:
                data = json.load(f)
                if isinstance(data, dict):
                    return data
    except Exception:
        pass
    return {}


def _save_history() -> None:
    try:
        os.makedirs(os.path.dirname(_HISTORY_FILE), exist_ok=True)
        with open(_HISTORY_FILE, "w", encoding="utf-8") as f:
            json.dump(_job_history, f, indent=2, default=str)
    except Exception:
        pass


_job_history: Dict[str, dict] = _load_history()


@router.get("")
def get_jobs(current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        live_jobs = msf_client.job_list()
        # Merge live jobs with local history; live MSF data takes priority
        all_jobs_list = list(live_jobs) if live_jobs else []
        live_jobs_dict = {str(j.get("job_id")): j for j in all_jobs_list}
        merged: Dict[str, dict] = {}
        changed = False
        for jid, hist in _job_history.items():
            if jid in live_jobs_dict:
                merged[jid] = {**hist, **live_jobs_dict[jid], "status": "running"}
            else:
                updated = dict(hist)
                if updated.get("status") == "running":
                    updated["status"] = "completed"
                    _job_history[jid]["status"] = "completed"
                    changed = True
                merged[jid] = updated
        if changed:
            _save_history()
        for jid, live in live_jobs_dict.items():
            if jid not in merged:
                merged[jid] = live
        return {"jobs": list(merged.values())}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/{job_id}/output")
def get_job_output(job_id: str, current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        # Try numeric conversion for MSF RPC
        try:
            numeric_id = int(job_id)
        except ValueError:
            numeric_id = None
        output = ""
        if numeric_id is not None:
            output = msf_client.job_output(numeric_id)
        # Fallback to local history if MSF no longer has the job
        if not output and job_id in _job_history:
            output = _job_history[job_id].get("output", "")
        return {"job_id": job_id, "output": output or ""}
    except Exception as e:
        # Return graceful response instead of 404/500
        return {"job_id": job_id, "output": ""}


@router.post("/{job_id}/stop")
def stop_job_route(job_id: str, current_user=Depends(get_current_user)):
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")
    try:
        try:
            numeric_id = int(job_id)
        except ValueError:
            numeric_id = None
        ok = False
        if numeric_id is not None:
            ok = msf_client.job_stop(numeric_id)
        if ok and str(job_id) in _job_history:
            _job_history[str(job_id)]["status"] = "stopped"
            _save_history()
        return {"job_id": job_id, "stopped": ok}
    except Exception as e:
        return {"job_id": job_id, "stopped": False, "error": str(e)}


@router.delete("")
def clear_all_jobs(current_user=Depends(get_current_user)):
    count = len(_job_history)
    _job_history.clear()
    _save_history()
    return {"deleted": count}


@router.delete("/{job_id}")
def delete_job(job_id: str, current_user=Depends(get_current_user)):
    if str(job_id) in _job_history:
        del _job_history[str(job_id)]
        _save_history()
        return {"deleted": job_id}
    return {"deleted": None}


def register_job(job_id: str, module: str, target: str = "", status: str = "running", output: str = ""):
    """Register a newly created or completed job in persistent local history."""
    _job_history[str(job_id)] = {
        "job_id": str(job_id),
        "name": module,
        "module": module,
        "type": module.split("/", 1)[0] if "/" in module else "module",
        "target": target,
        "status": status,
        "output": output,
        "start_time": datetime.now(timezone.utc).isoformat(),
    }
    _save_history()
