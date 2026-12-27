import socket
import struct
import time
  
  try:
      import umsgpack as msgpack
  except ImportError:
      import msgpack
  
  HOST = "192.168.1.253"
  PORT = 55553
  USER = "msfuser"
  PASS = "msfpass"
  
  def main():
      sock = socket.create_connection((HOST, PORT), timeout=10)
      sock.settimeout(10)
      print(f"Connected to {HOST}:{PORT}")
  
      # Try auth.login as msgpack array [msgid, method, params]
      msgid = 1
      request = msgpack.packb([msgid, "auth.login", [USER, PASS]])
      print(f"Sending {len(request)} bytes: {request.hex()}")
      sock.sendall(request)
  
      # Try to read response
      try:
          data = sock.recv(4096)
          print(f"Received {len(data)} bytes: {data.hex()}")
          print(f"Raw text: {data!r}")
          
          # Try unpacking
          try:
              unpacked = msgpack.unpackb(data, raw=False)
              print(f"Unpacked: {unpacked}")
          except Exception as e:
              print(f"Unpack error: {e}")
              
      except socket.timeout:
          print("TIMEOUT: No response from server within 10 seconds")
      
      sock.close()
  
  if __name__ == "__main__":
      main()
