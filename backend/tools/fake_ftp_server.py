#!/usr/bin/env python3
"""Fake FTP server that listens on port 21 and sends a random FTP version banner."""

import socket
import threading
import random
import sys
import os

VERSIONS = [
    "220 ProFTPD 1.3.7a Server ready.",
    "220 vsFTPd 3.0.5 ready.",
    "220 Microsoft FTP Service.",
    "220 FileZilla Server 0.9.60 beta",
    "220 Pure-FTPd [TLS] ready.",
    "220 Cerberus FTP Server 10.0.",
    "220 (vsFTPd 2.3.4)",
    "220 Welcome to the FTP server.",
]

HOST = "0.0.0.0"
PORT = 21


def handle_client(conn, addr):
    version = random.choice(VERSIONS)
    print(f"[+] Connection from {addr[0]}:{addr[1]}")
    print(f"    Sending banner: {version}")
    try:
        conn.sendall((version + "\r\n").encode())
        # Keep connection open briefly so scanner can read the banner
        conn.settimeout(5)
        while True:
            data = conn.recv(1024)
            if not data:
                break
            print(f"    Received: {data.decode(errors='ignore').strip()}")
            conn.sendall(b"530 Not logged in.\r\n")
    except socket.timeout:
        print("    Client timed out.")
    except Exception as e:
        print(f"    Error: {e}")
    finally:
        conn.close()


def main():
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        srv.bind((HOST, PORT))
    except PermissionError:
        print(f"[-] Cannot bind to port {PORT}. Run as Administrator/root.")
        sys.exit(1)
    srv.listen(5)
    print(f"[*] Fake FTP server listening on {HOST}:{PORT}")
    print("[*] Press Ctrl+C to stop.")
    try:
        while True:
            conn, addr = srv.accept()
            t = threading.Thread(target=handle_client, args=(conn, addr), daemon=True)
            t.start()
    except KeyboardInterrupt:
        print("\n[!] Shutting down.")
    finally:
        srv.close()


if __name__ == "__main__":
    main()
