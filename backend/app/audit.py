import os
import json
from datetime import datetime
from sqlalchemy.orm import Session
from .database import SessionLocal
from .models import AuditLog

AUDIT_LOG_PATH = os.getenv("AUDIT_LOG_PATH", "./logs/audit.log")


def write_audit_log(action: str, target: str = None, details: str = "", user_id: int = None):
    os.makedirs(os.path.dirname(AUDIT_LOG_PATH), exist_ok=True) if os.path.dirname(AUDIT_LOG_PATH) else None
    entry = {
        "timestamp": datetime.utcnow().isoformat(),
        "user_id": user_id,
        "action": action,
        "target": target,
        "details": details,
    }
    with open(AUDIT_LOG_PATH, "a", encoding="utf-8") as f:
        f.write(json.dumps(entry) + "\n")

    db = SessionLocal()
    try:
        log = AuditLog(user_id=user_id, action=action, target=target, details=details)
        db.add(log)
        db.commit()
    except Exception:
        db.rollback()
    finally:
        db.close()
