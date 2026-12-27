from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from .database import get_db
from .models import Target, AuditLog, Service, Scan
from .auth import get_current_user
from .audit import write_audit_log
from .msf_client import msf_client
import re

router = APIRouter()


class TargetCreate(BaseModel):
    host: str
    port: int = 22
    username: str = None
    password: str = None
    tags: str = ""


class TargetOut(BaseModel):
    id: int
    host: str
    port: int
    username: Optional[str] = None
    tags: Optional[str] = ""
    status: Optional[str] = "active"

    class Config:
        from_attributes = True


@router.post("", response_model=TargetOut)
def create_target(target: TargetCreate, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    host = (target.host or "").strip()
    if not host:
        raise HTTPException(status_code=400, detail="Host is required")
    db_target = Target(
        host=host,
        port=target.port,
        username=target.username or None,
        encrypted_password=target.password or None,
        tags=target.tags or "",
    )
    db.add(db_target)
    db.commit()
    db.refresh(db_target)
    write_audit_log(action="target_create", target=host, user_id=current_user.id)
    return db_target


@router.get("", response_model=list[TargetOut])
def list_targets(current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    return db.query(Target).all()


@router.get("/{target_id}", response_model=TargetOut)
def get_target(target_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    target = db.query(Target).filter(Target.id == target_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    return target


@router.get("/{target_id}/services")
def get_target_services(target_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    target = db.query(Target).filter(Target.id == target_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    return {
        "target": target.host,
        "services": [
            {
                "id": s.id,
                "port": s.port,
                "protocol": s.protocol,
                "state": s.state,
                "service_name": s.service_name,
                "version": s.version,
            }
            for s in target.services
        ],
    }


_RANK_ORDER = {
    "excellent": 0,
    "great": 1,
    "good": 2,
    "normal": 3,
    "average": 4,
    "low": 5,
    "manual": 6,
}


def _backfill_services_from_latest_scan(db: Session, target: Target):
    """Parse services from the target's latest Scan if the services table has no rows for it."""
    latest = (
        db.query(Scan)
        .filter(Scan.target_id == target.id)
        .order_by(Scan.started_at.desc())
        .first()
    )
    if not latest or not latest.result:
        return []
    created = []
    for line in latest.result.splitlines():
        m = re.match(r"^\s*(\d+)/(\w+)\s+(\w+)\s+(\S+)(?:\s+(.*))?$", line)
        if m:
            port, proto, state, svc, ver = m.groups()
            row = Service(
                target_id=target.id,
                port=int(port),
                protocol=proto,
                state=state,
                service_name=svc or "",
                version=(ver or "").strip(),
            )
            db.add(row)
            created.append(row)
    if created:
        db.commit()
    return created


@router.get("/{target_id}/attacks")
def find_attacks_for_target(target_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    """Armitage-style Find Attacks: match Metasploit modules against a target's saved open services."""
    target = db.query(Target).filter(Target.id == target_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    if not msf_client.is_connected():
        raise HTTPException(status_code=503, detail="MSF RPC unavailable")

    services = list(target.services)
    if not services:
        services = _backfill_services_from_latest_scan(db, target)

    results = []
    seen = set()
    for svc in services:
        if (svc.state or "").lower() != "open" or not svc.service_name:
            continue
        query = svc.service_name.lower()
        try:
            matches = msf_client.search_modules(query)
        except Exception:
            matches = []
        for m in matches[:25]:
            mtype = (m.get("type") or "").lower()
            mname = m.get("name") or ""
            key = (mtype, mname)
            if not mname or key in seen:
                continue
            seen.add(key)
            results.append({
                "port": svc.port,
                "service": svc.service_name,
                "type": mtype,
                "name": mname,
                "rank": m.get("rank", "normal"),
            })

    # Prioritize exploits first, then higher MSF rank
    results.sort(
        key=lambda a: (
            0 if a["type"].startswith("exploit") else 1 if a["type"] == "auxiliary" else 2,
            _RANK_ORDER.get(str(a["rank"]).lower(), 3),
            a["port"],
        )
    )
    return {"target": target.host, "services_count": len(services), "attacks": results}


@router.delete("/{target_id}")
def delete_target(target_id: int, current_user=Depends(get_current_user), db: Session = Depends(get_db)):
    target = db.query(Target).filter(Target.id == target_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target not found")
    db.delete(target)
    db.commit()
    write_audit_log(action="target_delete", target=target.host, user_id=current_user.id)
    return {"message": "deleted"}
