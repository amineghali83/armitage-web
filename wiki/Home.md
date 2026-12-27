# Armitage Web — Wiki

Welcome to the **Armitage Web** documentation!  
Armitage Web is a full-stack security orchestration platform inspired by Armitage, built with **FastAPI** (backend), **React + Vite** (frontend), and **Metasploit RPC**.

---

## Table of Contents

1. [Architecture Overview](#architecture-overview)
2. [Quick Start](#quick-start)
3. [Execution Modes (Local vs SSH)](#execution-modes-local-vs-ssh)
4. [Default Listener (`multi/handler`)](#default-listener-multihandler)
5. [Features Guide](#features-guide)
6. [Environment Variables](#environment-variables)
7. [Keyboard Shortcuts](#keyboard-shortcuts)
8. [Troubleshooting](#troubleshooting)

---

## Architecture Overview

- **Backend (`backend/`)** — Python FastAPI + SQLAlchemy (SQLite by default) + `pymetasploit3` + `paramiko`
  - REST API & WebSockets for live Nmap scans (`/scan/ws`), Meterpreter sessions (`/msf/sessions/ws/{id}`), and SSH terminals
  - Auto-syncs active Metasploit sessions into the `targets` table
  - Auto-starts a background `Exploit: multi/handler` listener job on startup if none exists
- **Frontend (`frontend/`)** — React 18 + Vite + Tailwind CSS
  - Interactive Network Topology with attack paths & pivot routes
  - Real-time consoles, playbooks, loot vault, PTES checklist, audit logs, and HTML/PDF reporting

---

## Quick Start

### Single Command (Windows PowerShell)
```powershell
.\start.ps1
```
Starts both backend (`http://localhost:8000`) and frontend (`http://localhost:3000`) in one terminal with color-coded `[backend]` and `[frontend]` logs. Press `Ctrl+C` to stop both cleanly.

### Default Login
- **Username:** `admin`
- **Password:** `admin123`

> Change the default password and `JWT_SECRET` before using outside a local lab.

### Metasploit RPC (on Kali Linux)
```bash
msfrpcd -U msfuser -P msfpass -a 0.0.0.0 -p 55553
```

---

## Execution Modes (Local vs SSH)

Controlled via `EXECUTION_MODE` in `backend/.env` or the **Settings** panel:

| Mode | Behavior |
|------|----------|
| `local` | Runs Nmap and system tools directly on the backend host (use when running **inside Kali Linux**). |
| `ssh` | Runs Nmap and system tools remotely via SSH using `SSH_HOST`, `SSH_USER`, and `SSH_PASS` (use from **Windows → Kali VM**). |
| `auto` | Uses `local` on Linux and `ssh` on non-Linux hosts. |

---

## Default Listener (`multi/handler`)

On backend startup, Armitage checks `job.list` for an active `Exploit: multi/handler` listener. If none is running, it launches one as a background job using:

- `DEFAULT_HANDLER_PAYLOAD` (selectable Meterpreter list in **Settings**)
- `DEFAULT_HANDLER_LHOST` (default: `0.0.0.0`)
- `DEFAULT_HANDLER_LPORT` (default: `4444`)

---

## Features Guide

- **Targets (`/targets`)** — Manage target hosts and parsed Nmap services. Automatically updated when new Metasploit sessions appear.
- **Network Topology (`/topology`)** — Subnet-grouped host map with drag-and-drop, 5s session auto-sync, red session attack arrows, and right-click **Pivot From Here...** routes.
- **Scan Orchestration (`/scan`)** — Preset Nmap scan profiles with real-time WebSocket console output. Pre-fills target when launched from Topology.
- **Scheduled Scans (`/scheduled-scans`)** — Manage recurring Nmap jobs per workspace with one-click **Run Now**.
- **Automated Playbooks (`/playbooks`)** — Chain Nmap scans with automatic Metasploit module matching.
- **Sessions Manager (`/msf/sessions`)** — KPI overview, search/filter, inline quick shell, and one-click links to the full console.
- **Meterpreter Console (`/msf/session/:id/console`)** — Multi-session tab bar, WebSocket live output, per-session command history (`↑`/`↓`), tab completion, and popup **File Explorer** (`pwd`, `ls`, folder navigation, file preview, download, delete).
- **Loot & Evidence Vault (`/loot`)** — Store credentials, hashes, files, and command outputs with severity tags and JSON export.
- **Engagement Notes & Checklist (`/notes`)** — Workspace notes and PTES testing checklist with progress bar.
- **Audit Logs (`/audit`)** — Filterable timeline of operator actions.
- **Reports (`/reports`)** — Executive & Technical live preview with **Export HTML** and **Print / Save PDF**.

---

## Environment Variables

Edit `backend/.env` (or use the **Settings** UI):

```env
JWT_SECRET=change_this_to_a_strong_random_secret

# Metasploit RPC
MSF_RPC_HOST=127.0.0.1
MSF_RPC_PORT=55553
MSF_RPC_USER=msfuser
MSF_RPC_PASS=msfpass
MSF_RPC_SSL=false

# Execution Mode: local | ssh | auto
EXECUTION_MODE=local

# SSH Settings (for remote mode)
SSH_HOST=192.168.1.253
SSH_USER=kali
SSH_PASS=kali
SSH_ENABLE_SCAN=false

# Default startup listener (multi/handler)
DEFAULT_HANDLER_PAYLOAD=windows/meterpreter/reverse_tcp
DEFAULT_HANDLER_LHOST=0.0.0.0
DEFAULT_HANDLER_LPORT=4444

# Logging: false = ERROR only, true = INFO/verbose
BACKEND_VERBOSE=false
```

---

## Keyboard Shortcuts

- `Ctrl+K` / `Cmd+K` — Open **Global Command Palette** (jump to any page or switch workspace)
- `↑` / `↓` — Navigate per-session command history in the Meterpreter Console
- `Tab` — Autocomplete common Meterpreter commands

---

## Troubleshooting

- **Backend shows no logs** — Expected when `BACKEND_VERBOSE=false` (ERROR only). Set `BACKEND_VERBOSE=true` in `backend/.env` to see full `INFO` logs.
- **SSH connection fails on a new OS** — Ensure `paramiko` is installed, Kali's SSH service is running (`sudo systemctl enable --now ssh`), and your VM uses Bridged or Host-Only networking.
- **Meterpreter File Explorer times out** — The popup enforces a 10s request timeout. Click **Refresh** or verify the session is responsive in the console.
