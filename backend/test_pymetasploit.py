"""
Test script for pymetasploit3 MsfRpcClient connection.
"""
import logging
import sys
import os

# Load .env if present
try:
    from dotenv import load_dotenv
    load_dotenv()
    print(".env loaded")
except ImportError:
    print("python-dotenv not installed, using system environment variables")

try:
    from pymetasploit3.msfrpc import MsfRpcClient
    print("pymetasploit3 imported successfully")
except ImportError as e:
    print(f"Failed to import pymetasploit3: {e}")
    print("Install with: pip install pymetasploit3")
    sys.exit(1)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s: %(message)s")
logger = logging.getLogger("test_pymetasploit")

HOST = os.getenv("MSF_RPC_HOST", "127.0.0.1")
PORT = int(os.getenv("MSF_RPC_PORT", "55553"))
USER = os.getenv("MSF_RPC_USER", "msfuser")
PASS = os.getenv("MSF_RPC_PASS", "msfpass")
SSL = os.getenv("MSF_RPC_SSL", "false").lower() == "true"

print(f"Connecting to {HOST}:{PORT} as {USER} (SSL={SSL})")

try:
    client = MsfRpcClient(
        password=PASS,
        username=USER,
        server=HOST,
        port=PORT,
        ssl=SSL,
    )
    print("Connected successfully!")

    # Test: get version
    version = client.core.version
    print(f"MSF Version: {version}")

    # Test: list modules
    modules = client.modules
    print(f"Modules type: {type(modules)}")
    print(f"Modules dir: {[m for m in dir(modules) if not m.startswith('_')]}")

except Exception as e:
    print(f"Connection failed: {type(e).__name__}: {e}")
    import traceback
    traceback.print_exc()
    sys.exit(1)
