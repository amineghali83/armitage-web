"""
MSF RPC client using pymetasploit3 (official library).
Replaces the broken raw socket implementation.
"""
import os
import time
import logging
from typing import Dict, List, Optional, Any

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

try:
    from pymetasploit3.msfrpc import MsfRpcClient as _PymsfRpcClient
except ImportError as e:
    raise ImportError(f"pymetasploit3 not installed: {e}")

logger = logging.getLogger(__name__)

MSF_RPC_HOST = os.getenv("MSF_RPC_HOST", "127.0.0.1")
MSF_RPC_PORT = int(os.getenv("MSF_RPC_PORT", "55553"))
MSF_RPC_USER = os.getenv("MSF_RPC_USER", "msf")
MSF_RPC_PASS = os.getenv("MSF_RPC_PASS", "")
MSF_RPC_SSL = os.getenv("MSF_RPC_SSL", "false").lower() == "true"

if not MSF_RPC_USER or not MSF_RPC_PASS:
    logger.warning("MSF_RPC_USER or MSF_RPC_PASS not set in environment (.env)")


class MsfRpcError(Exception):
    pass


class MsfRpcClient:
    """Wrapper around pymetasploit3 MsfRpcClient with consistent API."""

    # Map plural type names (used in URLs/API) to pymetasploit3 names
    # ModuleManager attributes are plural (exploits, auxiliary, payloads...)
    # ModuleManager.use() takes singular (exploit, auxiliary, payload...)
    ATTR_MAP = {
        "exploits": "exploits",
        "auxiliary": "auxiliary",
        "payloads": "payloads",
        "encoders": "encoders",
        "nops": "nops",
        "post": "post",
    }
    USE_MAP = {
        "exploits": "exploit",
        "auxiliary": "auxiliary",
        "payloads": "payload",
        "encoders": "encoder",
        "nops": "nop",
        "post": "post",
    }
    TYPE_MAP = ATTR_MAP  # alias for module-level functions

    def __init__(self):
        self._client: Optional[_PymsfRpcClient] = None
        self._connected = False

    def connect(self) -> bool:
        host = os.getenv("MSF_RPC_HOST", MSF_RPC_HOST)
        port = int(os.getenv("MSF_RPC_PORT", str(MSF_RPC_PORT)))
        user = os.getenv("MSF_RPC_USER", MSF_RPC_USER)
        password = os.getenv("MSF_RPC_PASS", MSF_RPC_PASS)
        ssl = os.getenv("MSF_RPC_SSL", str(MSF_RPC_SSL)).lower() == "true"
        try:
            self._client = _PymsfRpcClient(
                password,  # password is positional
                username=user,
                server=host,
                port=port,
                ssl=ssl,
            )
            self._connected = True
            logger.info(f"MSF RPC connected to {host}:{port}")
            return True
        except Exception as e:
            logger.error(f"MSF RPC connection failed: {e}")
            self._connected = False
            self._client = None
            return False

    def is_connected(self) -> bool:
        if not self._connected or self._client is None:
            return self.connect()
        return True

    def _attr_type(self, mtype: str) -> str:
        """For ModuleManager attribute access (plural)."""
        return self.ATTR_MAP.get(mtype, mtype)

    def _use_type(self, mtype: str) -> str:
        """For ModuleManager.use() (singular)."""
        return self.USE_MAP.get(mtype, mtype)

    # ------------------------------------------------------------------ #
    # Core
    # ------------------------------------------------------------------ #
    def core_version(self) -> Dict[str, Any]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            return self._client.core.version
        except Exception as e:
            logger.error(f"core.version failed: {e}")
            raise

    def get_version(self) -> Dict[str, Any]:
        """Backward-compatible alias for core_version()."""
        return self.core_version()

    # ------------------------------------------------------------------ #
    # Modules
    # ------------------------------------------------------------------ #
    def modules_type(self, mtype: str) -> List[str]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            attr_name = self._attr_type(mtype)
            attr = getattr(self._client.modules, attr_name, None)
            if attr is None:
                return []
            return list(attr) if isinstance(attr, (list, tuple)) else []
        except Exception as e:
            logger.warning(f"modules.{mtype} failed: {e}")
            return []

    def search_modules(self, query: str) -> List[Dict[str, Any]]:
        """Fast module search by service name.
        Only filters module names locally — no slow RPC detail calls.
        Details are fetched on-demand when user clicks View Details.
        """
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        results: List[Dict[str, Any]] = []
        query_words = [w for w in query.lower().split() if len(w) >= 3]
        module_types = ["exploits", "auxiliary", "payloads", "encoders", "nops", "post"]

        for mtype in module_types:
            try:
                names = self.modules_type(mtype)
                # Match modules where ALL query words appear in the name (AND logic)
                matching_names = [
                    n for n in names
                    if all(w in str(n).lower() for w in query_words)
                ]
                # Fallback: if no multi-word matches, try ANY word match (OR logic)
                if not matching_names and query_words:
                    matching_names = [
                        n for n in names
                        if any(w in str(n).lower() for w in query_words)
                    ]
                for name in matching_names:
                    results.append({
                        "type": mtype,
                        "name": str(name),
                        "description": "",
                        "fullname": "",
                    })
            except Exception as e:
                logger.warning(f"search_modules list({mtype}) failed: {e}")
                continue

        return results

    def module_info(self, mtype: str, name: str) -> Dict[str, Any]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            use_type = self._use_type(mtype)
            mod = self._client.modules.use(use_type, name)

            # Read info directly from module object attributes (pymetasploit3 pattern)
            info = {
                "name": str(getattr(mod, "name", name)),
                "fullname": str(getattr(mod, "fullname", "")),
                "description": str(getattr(mod, "description", "")),
                "rank": str(getattr(mod, "rank", "unknown")),
                "disclosure_date": str(getattr(mod, "disclosure_date", "")),
                "license": str(getattr(mod, "license", "")),
                "references": getattr(mod, "references", []) or [],
            }

            # Also try mod.info dict if it exists and is a dict
            try:
                raw_info = getattr(mod, "info", None)
                if isinstance(raw_info, dict):
                    for key in ("description", "desc", "summary"):
                        val = raw_info.get(key, "")
                        if val and not info["description"]:
                            info["description"] = str(val)
                    if raw_info.get("fullname") and not info["fullname"]:
                        info["fullname"] = str(raw_info.get("fullname"))
            except Exception:
                pass

            logger.info(f"module_info({mtype}, {name}) returned: description='{info['description'][:80]}...'")
            return info
        except Exception as e:
            logger.warning(f"module.info({mtype}, {name}) failed: {e}")
            return {}

    def module_options(self, mtype: str, name: str) -> Dict[str, Any]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            use_type = self._use_type(mtype)
            mod = self._client.modules.use(use_type, name)

            # Try mod.info dict first
            try:
                raw_info = getattr(mod, "info", None)
                if isinstance(raw_info, dict):
                    opts = raw_info.get("options", {})
                    if isinstance(opts, dict) and opts:
                        return self._normalize_options(opts)
            except Exception:
                pass

            # Fallback: mod.options attribute (dict or list)
            opts = getattr(mod, "options", None)
            if isinstance(opts, dict):
                return self._normalize_options(opts)
            if isinstance(opts, list):
                return {n: {"required": "unknown", "description": "", "default": ""} for n in opts}
            return {}
        except Exception as e:
            logger.warning(f"module.options({mtype}, {name}) failed: {e}")
            return {}

    def execute_module(self, mtype: str, name: str, options: Dict[str, str],
                       payload: Optional[str] = None) -> Dict[str, Any]:
        """Alias for module_execute — callable directly on the instance."""
        return self.module_execute(mtype, name, options, payload)

    def module_use(self, mtype: str, name: str) -> bool:
        """Load a module for execution."""
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            use_type = self._use_type(mtype)
            mod = self._client.modules.use(use_type, name)
            return mod is not None
        except Exception as e:
            logger.warning(f"module.use({mtype}, {name}) failed: {e}")
            return False

    def module_execute(self, mtype: str, name: str, options: Dict[str, str],
                       payload: Optional[str] = None) -> Dict[str, Any]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            use_type = self._use_type(mtype)
            mod = self._client.modules.use(use_type, name)

            # Fetch option metadata so we can convert by declared type
            option_meta: Dict[str, Any] = {}
            try:
                info = getattr(mod, "info", None)
                if isinstance(info, dict):
                    raw_opts = info.get("options", {})
                    if isinstance(raw_opts, dict):
                        for opt_name, opt_meta in raw_opts.items():
                            if isinstance(opt_meta, dict):
                                option_meta[str(opt_name)] = str(opt_meta.get("type", "string"))
            except Exception as _e:
                logger.warning(f"Could not read option metadata: {_e}")

            # Set options with debug logging and type-aware conversion
            for key, value in options.items():
                if key.upper() == "PAYLOAD":
                    continue

                opt_type = option_meta.get(key, "string")

                # Convert based on declared MSF option type
                if isinstance(value, str):
                    lv = value.strip()
                    print(f"the type is -->{opt_type}")
                    if opt_type in {"boolean", "bool"}:
                        value = lv.lower() in {"true", "1", "yes", "on"}
                    elif opt_type in {"integer", "int"}:
                        try:
                            value = int(lv)
                        except ValueError:
                            pass  # leave as string, MSF will validate
                    elif opt_type in {"float", "double"}:
                        try:
                            value = float(lv)
                        except ValueError:
                            pass
                    # string type stays as string

                # Skip empty string values — let MSF use its default
                if isinstance(value, str) and value.strip() == '':
                    logger.info(f"Skipping empty option {key}")
                    continue

                logger.info(f"Setting module option {key} = {value!r} (type={type(value).__name__}, msf_type={opt_type})")
                mod[key] = value
            if payload:
                logger.info(f"Setting PAYLOAD = {payload!r}")
                mod["PAYLOAD"] = payload
            logger.info(f"Calling mod.execute() for {mtype}/{name}")
            result = mod.execute()
            logger.info(f"mod.execute() result: {result!r} (type={type(result).__name__})")
            from app.jobs import register_job
            # Extract actual job_id from result for local history tracking
            actual_job_id = result.get("job_id") if isinstance(result, dict) else None
            if actual_job_id is not None:
                register_job(str(actual_job_id), name, options.get("RHOSTS", options.get("RHOST", "")))
            return result if isinstance(result, dict) else {"output": str(result)}
        except Exception as e:
            logger.error(f"module.execute({mtype}, {name}) failed: {e}")
            return {"error": str(e)}

    def module_execute_console(self, mtype: str, name: str, options: Dict[str, Any],
                               payload: Optional[str] = None, timeout: int = 45) -> Dict[str, Any]:
        """Execute a module via an MSF console and capture its full verbose output."""
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        console = None
        try:
            use_type = self._use_type(mtype)
            console = self._client.consoles.console()
            # Drain initial banner
            time.sleep(0.3)
            console.read()

            cmds = [f"use {use_type}/{name}"]
            has_verbose = any(k.upper() == "VERBOSE" for k in options)
            for key, value in options.items():
                if key.upper() == "PAYLOAD":
                    continue
                if isinstance(value, str) and value.strip() == "":
                    continue
                cmds.append(f"set {key} {value}")
            if not has_verbose and (mtype == "auxiliary" or name.startswith("scanner/")):
                cmds.append("set VERBOSE true")
            if payload:
                cmds.append(f"set PAYLOAD {payload}")
            cmds.append("run" if use_type in ("auxiliary", "post") else "exploit -j -z")

            console.write("\n".join(cmds) + "\n")

            output_chunks = []
            deadline = time.time() + timeout
            idle_reads = 0
            while time.time() < deadline:
                time.sleep(0.5)
                res = console.read()
                data = res.get("data", "") if isinstance(res, dict) else ""
                busy = res.get("busy", False) if isinstance(res, dict) else False
                if data:
                    output_chunks.append(data)
                    idle_reads = 0
                elif not busy:
                    idle_reads += 1
                    if idle_reads >= 2:
                        break

            full_output = "".join(output_chunks).strip()
            return {"output": full_output, "status": "completed"}
        except Exception as e:
            logger.error(f"module_execute_console({mtype}, {name}) failed: {e}")
            return {"error": str(e)}
        finally:
            if console is not None:
                try:
                    console.destroy()
                except Exception:
                    pass

    @staticmethod
    def _normalize_options(opts: Any) -> Dict[str, Any]:
        """Normalize MSF options dict to {name: {required, description, default}}."""
        result: Dict[str, Any] = {}
        if not isinstance(opts, dict):
            return result
        for name, meta in opts.items():
            name_str = str(name)
            if isinstance(meta, dict):
                required = meta.get("required", False)
                result[name_str] = {
                    "type": str(meta.get("type", "string")),
                    "required": "true" if required is True or str(required).lower() in ("true", "1", "yes") else "false",
                    "description": str(meta.get("description", "")),
                    "default": str(meta.get("default", "")),
                }
            elif isinstance(meta, bool):
                result[name_str] = {
                    "required": "true" if meta else "false",
                    "description": "",
                    "default": "",
                }
            else:
                result[name_str] = {
                    "required": "unknown",
                    "description": str(meta) if meta else "",
                    "default": "",
                }
        return result

    # ------------------------------------------------------------------ #
    # Sessions
    # ------------------------------------------------------------------ #
    def session_list(self) -> List[Dict[str, Any]]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            return self._client.call('session.list')
        except Exception as e:
            logger.warning(f"session.list failed: {e}")
            return []

    def _get_session(self, session_id: str):
        """Return a pymetasploit3 session object (MeterpreterSession or ShellSession)."""
        sess_mgr = getattr(self._client, "sessions", None)
        if sess_mgr is None:
            return None
        session_fn = getattr(sess_mgr, "session", None)
        if session_fn is None:
            return None
        return session_fn(str(session_id))

    def session_read(self, session_id: str) -> str:
        """Read output from a Meterpreter/shell session."""
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            sess = self._get_session(session_id)
            if sess is None:
                logger.error(f"session_read: session {session_id} not available")
                return ""
            result = sess.read()
            return str(result) if result else ""
        except Exception as e:
            logger.error(f"session.read({session_id}) failed: {e}")
            return ""

    def session_run(self, session_id: str, command: str, timeout: float = 6.0) -> str:
        """Run a command on a Meterpreter/shell session and return output."""
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            sess = self._get_session(session_id)
            if sess is None:
                logger.error(f"session_run: session {session_id} not available")
                return ""
            # Use non-blocking write + polling read so commands never hang
            # (pymetasploit3's run_with_output can block indefinitely on some sessions)
            sess.write(command if command.endswith("\n") else command + "\n")
            output_chunks = []
            deadline = time.time() + timeout
            while time.time() < deadline:
                time.sleep(0.3)
                chunk = sess.read()
                if chunk:
                    output_chunks.append(str(chunk))
                elif output_chunks:
                    # Drain one extra beat then finish
                    break
            return "".join(output_chunks)
        except Exception as e:
            logger.error(f"session.run({session_id}) failed: {e}")
            return ""

    # ------------------------------------------------------------------ #
    # Jobs
    # ------------------------------------------------------------------ #
    def job_list(self) -> List[Dict[str, Any]]:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            raw = self._client.call("job.list")
            logger.info(f"job.list raw response: {raw!r} (type={type(raw).__name__})")
            # Metasploit RPC returns dict {job_id: name_or_info, ...}; normalize to list
            if isinstance(raw, dict):
                jobs = []
                for job_id, info in raw.items():
                    if isinstance(info, dict):
                        entry = dict(info)
                        entry["job_id"] = str(job_id)
                        entry.setdefault("status", "running")
                    else:
                        name = str(info)
                        job_type = "unknown"
                        if ":" in name:
                            job_type = name.split(":", 1)[0].strip().lower()
                        entry = {
                            "job_id": str(job_id),
                            "name": name,
                            "type": job_type,
                            "status": "running",
                        }
                    jobs.append(entry)
                return jobs
            return list(raw) if isinstance(raw, (list, tuple)) else []
        except Exception as e:
            logger.warning(f"job.list failed: {e}")
            return []

    def job_stop(self, job_id: int) -> bool:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            self._client.call("job.stop", [str(job_id)])
            return True
        except Exception as e:
            # Job may already be finished/removed from MSF — treat as already stopped
            logger.warning(f"job.stop({job_id}): job may already be finished ({e})")
            return False

    def job_output(self, job_id: int) -> str:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        # Standard Metasploit RPC exposes job.info (not job.output); try job.info first
        try:
            info = self._client.call("job.info", [str(job_id)])
            if isinstance(info, dict):
                if info.get("error"):
                    logger.debug(f"job.info({job_id}) returned error: {info.get('error_message')}")
                    return ""
                import json
                return json.dumps(info, indent=2, default=str)
            return str(info) if info else ""
        except Exception as e:
            logger.debug(f"job.info({job_id}) unavailable ({e}), trying job.output")
        try:
            out = self._client.call("job.output", [str(job_id)])
            return str(out) if out else ""
        except Exception as e:
            logger.warning(f"job.output({job_id}): job may already be finished ({e})")
            return ""

    # ------------------------------------------------------------------ #
    # Sessions
    # ------------------------------------------------------------------ #
    def session_write(self, session_id: str, data: str) -> bool:
        if not self.is_connected():
            raise ConnectionError("MSF RPC not connected")
        try:
            sess = self._get_session(session_id)
            if sess is None:
                logger.error(f"session_write: session {session_id} not available")
                return False
            sess.write(data)
            return True
        except Exception as e:
            logger.error(f"session.write({session_id}) failed: {e}")
            return False

    def close(self):
        self._connected = False
        self._client = None


# Singleton instance
msf_client = MsfRpcClient()


# ------------------------------------------------------------------ #
# Backward-compatible module-level functions
# ------------------------------------------------------------------ #
def get_version() -> Dict[str, Any]:
    return msf_client.core_version()


def list_modules() -> List[Dict[str, Any]]:
    result: List[Dict[str, Any]] = []
    module_types = ["exploits", "auxiliary", "payloads", "encoders", "nops", "post"]
    for mtype in module_types:
        names = msf_client.modules_type(mtype)
        for name in names:
            result.append({"type": mtype, "name": str(name)})
    return result


def get_module_details(module_type: str, module_name: str) -> Dict[str, Any]:
    norm_type = MsfRpcClient.TYPE_MAP.get(module_type, module_type)
    info = msf_client.module_info(norm_type, module_name)
    options = msf_client.module_options(norm_type, module_name)

    # Try multiple possible keys for description (pymetasploit3 may use different keys)
    description = ""
    logger.info(f"module_info({norm_type}, {module_name}) returned: {info} (type={type(info).__name__})")
    if isinstance(info, dict):
        for key in ("description", "desc", "summary", "details"):
            val = info.get(key, "")
            if val:
                description = str(val)
                break
    else:
        # pymetasploit3 may return an object with attributes
        for key in ("description", "desc", "summary", "details"):
            val = getattr(info, key, "") if info else ""
            if val:
                description = str(val)
                break

    return {
        "name": module_name,
        "type": norm_type,
        "fullname": str(info.get("fullname", "")) if isinstance(info, dict) else "",
        "description": description,
        "rank": str(info.get("rank", "unknown")) if isinstance(info, dict) else "unknown",
        "disclosure_date": str(info.get("disclosure_date", "")) if isinstance(info, dict) else "",
        "license": str(info.get("license", "")) if isinstance(info, dict) else "",
        "references": info.get("references", []) if isinstance(info, dict) else [],
        "options": options,
    }


def get_module_options(module_type: str, module_name: str) -> Dict[str, Any]:
    norm_type = MsfRpcClient.TYPE_MAP.get(module_type, module_type)
    return msf_client.module_options(norm_type, module_name)


def execute_module(module_type: str, module_name: str, options: Dict[str, str]) -> Dict[str, Any]:
    norm_type = MsfRpcClient.TYPE_MAP.get(module_type, module_type)
    payload = options.get("PAYLOAD")
    return msf_client.module_execute(norm_type, module_name, options, payload or None)


def list_sessions() -> List[Dict[str, Any]]:
    return msf_client.session_list()


# ------------------------------------------------------------------ #
# Jobs
# ------------------------------------------------------------------ #
def list_jobs() -> List[Dict[str, Any]]:
    return msf_client.job_list()


def stop_job(job_id: int) -> bool:
    return msf_client.job_stop(job_id)


def job_output(job_id: int) -> str:
    return msf_client.job_output(job_id)
