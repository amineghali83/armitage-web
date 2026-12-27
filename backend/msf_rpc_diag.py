import socket
  import ssl
  import time
  import logging
  import sys
  
  try:
      import umsgpack as msgpack
  except ImportError:
      import msgpack
  
  logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s: %(message)s")
  logger = logging.getLogger("msf_rpc_diag")
  
  HOST = "192.168.1.253"
  PORT = 55553
  USER = "msfuser"
  PASS = "msfpass"
  
  
  def recv_exact(sock, n, timeout=5):
      """Read exactly n bytes or timeout."""
      sock.settimeout(timeout)
      data = b""
      while len(data) < n:
          try:
              chunk = sock.recv(n - len(data))
              if not chunk:
                  break
              data += chunk
          except socket.timeout:
              break
      return data
  
  
  def try_plain_tcp():
      """Attempt 1: Plain TCP, length-prefixed msgpack."""
      logger.info("--- Attempt 1: Plain TCP + length-prefixed msgpack ---")
      try:
          sock = socket.create_connection((HOST, PORT), timeout=10)
          logger.info("TCP connected")
  
          # Check for server greeting
          greeting = recv_exact(sock, 1024, timeout=2)
          if greeting:
              logger.info(f"Server greeting ({len(greeting)} bytes): {greeting.hex()}")
          else:
              logger.info("No server greeting")
  
          msgid = 1
          payload = msgpack.packb([msgid, "auth.login", [USER, PASS]])
          header = struct.pack(">I", len(payload))
          sock.sendall(header + payload)
          logger.info(f"Sent {len(header + payload)} bytes")
  
          resp = recv_exact(sock, 4, timeout=5)
          if resp:
              length = struct.unpack(">I", resp)[0]
              body = recv_exact(sock, length, timeout=5)
              logger.info(f"Response: {body.hex()}")
              try:
                  unpacked = msgpack.unpackb(body, raw=False)
                  logger.info(f"Unpacked: {unpacked}")
                  return True
              except Exception as e:
                  logger.error(f"Unpack error: {e}")
          else:
              logger.warning("No response to auth.login")
          sock.close()
      except Exception as e:
          logger.error(f"Error: {e}")
      return False
  
  
  def try_ssl():
      """Attempt 2: SSL/TLS wrapped socket."""
      logger.info("--- Attempt 2: SSL/TLS ---")
      try:
          context = ssl.create_default_context()
          context.check_hostname = False
          context.verify_mode = ssl.CERT_NONE
          sock = socket.create_connection((HOST, PORT), timeout=10)
          ssock = context.wrap_socket(sock, server_hostname=HOST)
          logger.info("SSL connected")
  
          msgid = 1
          payload = msgpack.packb([msgid, "auth.login", [USER, PASS]])
          header = struct.pack(">I", len(payload))
          ssock.sendall(header + payload)
          logger.info(f"Sent {len(header + payload)} bytes")
  
          resp = recv_exact(ssock, 4, timeout=5)
          if resp:
              length = struct.unpack(">I", resp)[0]
              body = recv_exact(ssock, length, timeout=5)
              logger.info(f"Response: {body.hex()}")
              try:
                  unpacked = msgpack.unpackb(body, raw=False)
                  logger.info(f"Unpacked: {unpacked}")
                  return True
              except Exception as e:
                  logger.error(f"Unpack error: {e}")
          else:
              logger.warning("No response to auth.login")
          ssock.close()
      except Exception as e:
          logger.error(f"SSL Error: {e}")
      return False
  
  
  def try_core_version():
      """Attempt 3: Just core.version (no auth) to see if any RPC works."""
      logger.info("--- Attempt 3: core.version (no auth) ---")
      try:
          sock = socket.create_connection((HOST, PORT), timeout=10)
          logger.info("TCP connected")
  
          msgid = 1
          payload = msgpack.packb([msgid, "core.version", []])
          header = struct.pack(">I", len(payload))
          sock.sendall(header + payload)
          logger.info(f"Sent core.version request")
  
          resp = recv_exact(sock, 4, timeout=5)
          if resp:
              length = struct.unpack(">I", resp)[0]
              body = recv_exact(sock, length, timeout=5)
              logger.info(f"Response: {body.hex()}")
              try:
                  unpacked = msgpack.unpackb(body, raw=False)
                  logger.info(f"Unpacked: {unpacked}")
                  return True
              except Exception as e:
                  logger.error(f"Unpack error: {e}")
          else:
              logger.warning("No response to core.version")
          sock.close()
      except Exception as e:
          logger.error(f"Error: {e}")
      return False
  
  
  if __name__ == "__main__":
      import struct
      results = []
      results.append(("Plain TCP", try_plain_tcp()))
      results.append(("SSL/TLS", try_ssl()))
      results.append(("core.version", try_core_version()))
  
      logger.info("=" * 60)
      for name, ok in results:
          logger.info(f"{name}: {'SUCCESS' if ok else 'FAILED'}")
  
      if not any(ok for _, ok in results):
          logger.error("\nAll attempts failed. Check on Kali:")
          logger.error("  1. How was msfrpcd started? (with -S for SSL?)")
          logger.error("  2. cat /var/log/metasploit/msfrpcd.log  (or run msfrpcd in foreground to see errors)")
          logger.error("  3. Try: msfrpcd -U msfuser -P msfpass -a 0.0.0.0  (no -S flag)")
