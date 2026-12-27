from fastapi import APIRouter, Depends
from .auth import get_current_user

router = APIRouter()


@router.get("")
def list_reports(current_user=Depends(get_current_user)):
    return {"reports": []}


@router.post("/generate")
def generate_report(format: str = "json", current_user=Depends(get_current_user)):
    if format not in ("json", "pdf"):
        return {"error": "unsupported format"}
    return {"format": format, "status": "generated"}
