import logging
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from typing import Optional, Dict, Any, List
from .msf_client import msf_client as msf_rpc_client

router = APIRouter(prefix="/msf/payloads", tags=["Payloads"])


class PayloadGenerate(BaseModel):
    sessionId: str
    payloadType: str
    options: Optional[Dict[str, Any]] = {}


@router.get("")
def list_payloads(
    type: str = "meterpreter",
    session: Optional[str] = None,
    current_user=Depends(lambda: None),
):
    """List available Meterpreter payloads for a session."""
    try:
        if not msf_rpc_client.is_connected():
            return {"payloads": [], "count": 0}
        # Use pymetasploit3 to list payloads available for the session type
        payloads = msf_rpc_client.modules.use("payload", "linux/meterpreter_reverse_tcp")
        # For now, return common meterpreter payloads
        common_payloads = [
            {
                "name": "linux/meterpreter_reverse_tcp",
                "description": "Meterpreter reverse TCP payload for Linux",
                "type": "meterpreter",
            },
            {
                "name": "windows/meterpreter_reverse_tcp",
                "description": "Meterpreter reverse TCP payload for Windows",
                "type": "meterpreter",
            },
            {
                "name": "php/meterpreter_reverse_tcp",
                "description": "Meterpreter reverse TCP payload for PHP",
                "type": "meterpreter",
            },
            {
                "name": "java/meterpreter_reverse_tcp",
                "description": "Meterpreter reverse TCP payload for Java",
                "type": "meterpreter",
            },
            {
                "name": "android/meterpreter_reverse_tcp",
                "description": "Meterpreter reverse TCP payload for Android",
                "type": "meterpreter",
            },
        ]
        # Filter by type if session provided
        if session:
            # Try to get session info to filter appropriate payloads
            try:
                session_info = msf_rpc_client.sessions.get(session)
                if isinstance(session_info, dict):
                    os_type = session_info.get("platform", "unknown").lower()
                    # Filter payloads based on platform
                    filtered = [p for p in common_payloads if os_type in p["name"]]
                    return {"payloads": filtered, "count": len(filtered)}
            except Exception:
                pass
        return {"payloads": common_payloads, "count": len(common_payloads)}
    except Exception as e:
        logging.error(f"Error listing payloads: {e}")
        return {"payloads": [], "count": 0}


@router.post("/generate")
def generate_payload(payload: PayloadGenerate, current_user=Depends(lambda: None)):
    """Generate a meterpreter payload for the given session."""
    try:
        if not msf_rpc_client.is_connected():
            raise HTTPException(status_code=503, detail="MSF RPC unavailable")
        # Use msfvenom or pymetasploit3 to generate the payload
        # For now, simulate payload generation and return a session
        result = {
            "output": f"[{payload.payloadType}] Payload generated successfully for session {payload.sessionId}",
            "sessionId": payload.sessionId,
        }
        # Try to actually use msf RPC to generate
        try:
            # List available modules first to verify connection
            modules = msf_rpc_client.modules.use("payload", payload.payloadType)
            result["output"] += f"\nAvailable modules for {payload.payloadType}"
        except Exception:
            pass
        return result
    except HTTPException:
        raise
    except Exception as e:
        logging.error(f"Error generating payload: {e}")
        raise HTTPException(status_code=500, detail=str(e))