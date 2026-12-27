<<<<<<< HEAD
# Armitage-like Security Orchestration Tool

A full-stack security automation platform inspired by Armitage, built with **Python FastAPI** (backend) and **React + Vite** (frontend), with **Metasploit RPC API** integration for exploit orchestration, real-time Nmap scanning, visual network topology, and live session management.

<p align="center">
  <a href="https://www.youtube.com/watch?v=2L1xUFjbHVI">
    <img src="https://img.youtube.com/vi/2L1xUFjbHVI/maxresdefault.jpg" alt="Watch the video" width="600" />
  </a>
</p>

## Setup Video :
[https://youtu.be/2L1xUFjbHVI](https://youtu.be/2L1xUFjbHVI)
## 🚀 Features

- **Target Management** — Add, edit, tag, and organize targets with parsed Nmap services and automatic sync from active Metasploit sessions
- **Network Topology & Attack Paths** — Interactive subnet map with drag-and-drop nodes, 5-second auto-sync for active sessions, attack path arrows, and custom pivot routes
- **Scan Orchestration (Real-Time Nmap)** — Preset Nmap scan profiles with live WebSocket console output, local or remote SSH execution, and scan history
- **Scheduled / Recurring Scans** — Define and trigger recurring Nmap scans per workspace
- **Automated Playbooks** — Chain Nmap reconnaissance steps with automatic Metasploit module matching
- **Metasploit RPC Integration** — Browse modules, run exploits, manage jobs, and auto-start a default `multi/handler` listener on startup
- **MSF Session Manager & Meterpreter Console** — KPI summary, live multi-session tabs, WebSocket real-time shell, popup **File Explorer**, per-session command history (`↑`/`↓`), and tab completion
- **Execution Mode Switching** — Run tools **locally** (inside Kali Linux), **remotely via SSH** (Windows → Kali), or **auto-detect**
- **Workspace / Engagement Isolation** — Switch and create engagements from the top bar (`Ctrl+K` command palette supported)
- **Loot & Evidence Vault** — Collect credentials, hashes, files, and command outputs with severity tags and JSON export
- **Engagement Notes & PTES Checklist** — Track operator notes and testing progress per workspace
- **Enhanced Reporting** — Executive & Technical live report preview with standalone HTML export and Print/Save PDF
- **Audit Log & Activity Feed** — Filterable timeline of operator actions across scans, Metasploit, SSH, and settings
- **Global Command Palette (`Ctrl+K`)** — Quick keyboard navigation across pages and workspaces
- **JWT Authentication** — Role-based access control (Admin / User)

## 📁 Project Structure

```text
Armitage/
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, startup default multi/handler, /audit/logs
│   │   ├── auth.py              # JWT auth utilities & dependencies
│   │   ├── audit.py             # Audit logging
│   │   ├── database.py          # SQLAlchemy session/engine
│   │   ├── models.py            # DB models (User, Target, Service, Scan, MSFSession, AuditLog)
│   │   ├── executor.py          # Execution mode helper (local / ssh / auto)
│   │   ├── scanner.py           # Nmap scan orchestration & live WebSocket streaming
│   │   ├── targets.py           # Target CRUD
│   │   ├── ssh_runner.py        # SSH command runner
│   │   ├── terminal.py          # WebSocket terminal proxy
│   │   ├── reports.py           # Report generation
│   │   ├── settings.py          # Persistent .env settings & live MSF reconnect
│   │   ├── msf_client.py        # Metasploit RPC client (pymetasploit3)
│   │   ├── modules.py           # MSF module browser
│   │   ├── exploits.py          # MSF exploit execution
│   │   ├── jobs.py              # MSF job tracking
│   │   └── sessions.py          # MSF session management & WebSocket shell
│   ├── .env / .env.example      # Backend environment variables
│   ├── requirements.txt         # Python dependencies
│   ├── seed_admin.py            # Seed default admin user
│   └── armitage.db              # SQLite database (created on first run)
├── frontend/
│   └── src/
│       ├── App.js               # Routing, sidebar, workspace switcher, command palette
│       ├── context/             # AuthContext, WorkspaceContext
│       ├── services/            # API client (axios)
│       └── components/
│           ├── Dashboard.js
│           ├── TargetDashboard.js
│           ├── NetworkTopology.js
│           ├── ScanRunner.js
│           ├── ScheduledScans.js
│           ├── Playbooks.js
│           ├── ModuleBrowser.js
│           ├── ExploitRunner.js
│           ├── SessionManager.js
│           ├── MeterpreterShellConsole.js
│           ├── SessionFileExplorer.js
│           ├── JobExplorer.js
│           ├── MsfConsole.js
│           ├── LiveTerminal.js
│           ├── LootVault.js
│           ├── EngagementNotes.js
│           ├── AuditLogs.js
│           ├── CommandPalette.js
│           ├── ReportViewer.js
│           └── Settings.js
├── start.ps1                    # Start backend & frontend in one terminal
├── docker-compose.yml           # Docker deployment
└── README.md
```

## ⚙️ Prerequisites

- **Python 3.10+** (3.11+ recommended)
- **Node.js 16–20** and npm
- **Metasploit Framework** (`msfrpcd`) — local on Kali Linux or remote over the network
- **Nmap** — installed locally (Kali) or on the remote SSH host
- **OpenSSH server** (when using SSH execution mode or SSH terminal)

## 🛠 Quick Start

### Option A: Single Command (Windows PowerShell)

From the project root:

```powershell
.\start.ps1
```

Both backend (`http://localhost:8000`) and frontend (`http://localhost:3000`) run in the **same terminal** with `[backend]` and `[frontend]` log prefixes. Press `Ctrl+C` to stop both cleanly.

### Option B: Docker

```powershell
docker-compose up --build
```

### Option C: Manual Setup

#### 1. Backend
```powershell
cd backend
python -m venv venv
venv\Scripts\Activate.ps1
Copy-Item .env.example .env
pip install -r requirements.txt
python seed_admin.py
uvicorn app.main:app --reload --port 8000
```

> **Windows + Python 3.14 note:** `requirements.txt` includes `sqlalchemy>=2.0.36` and `bcrypt==4.0.1` (for `passlib` compatibility). If `msgpack` fails to build (missing Visual C++ Build Tools), run:
> ```powershell
> $env:MSGPACK_PUREPYTHON="1"
> pip install -r requirements.txt
> ```
> Or use Python **3.11–3.13**, which have prebuilt wheels for everything.
> `seed_admin.py` uses direct `bcrypt` hashing and supports optional `ADMIN_USERNAME` / `ADMIN_PASSWORD` env vars.

API docs: `http://localhost:8000/docs`

#### 2. Frontend
```powershell
cd frontend
npm install
npm start
```

### 3. Metasploit RPC Daemon (on Kali Linux)

```bash
msfrpcd -U msfuser -P msfpass -a 0.0.0.0 -p 55553
```

On backend startup, Armitage connects to `msfrpcd` and checks for an active `Exploit: multi/handler` listener job. If none exists, it automatically launches one in the background using the configured `DEFAULT_HANDLER_*` settings.

## 🔑 Default Credentials

| Username | Password               | Role  |
| -------- | -----------------------| ----  |
| `admin` | `change_me_after_login` | Admin |

**Change the default password immediately after first login.**

## 🌐 Environment Variables

### Frontend (`frontend/.env`)
```env
REACT_APP_API_URL=http://localhost:8000
```

### Backend (`backend/.env`)
All of these can also be updated directly from the **Settings** panel in the UI:

```env
JWT_SECRET=change_this_to_a_strong_random_secret

# Metasploit RPC
MSF_RPC_HOST=127.0.0.1
MSF_RPC_PORT=55553
MSF_RPC_USER=msfuser
MSF_RPC_PASS=msfpass
MSF_RPC_SSL=false

# Execution Mode: local (inside Kali), ssh (remote Kali VM), or auto
EXECUTION_MODE=local

# SSH Connection (used when EXECUTION_MODE=ssh)
SSH_HOST=192.168.1.253
SSH_USER=kali
SSH_PASS=kali
SSH_ENABLE_SCAN=false

# Default startup listener (multi/handler)
DEFAULT_HANDLER_PAYLOAD=windows/meterpreter/reverse_tcp
DEFAULT_HANDLER_LHOST=0.0.0.0
DEFAULT_HANDLER_LPORT=4444

# Backend logging: false = ERROR only, true = INFO/verbose
BACKEND_VERBOSE=false
```

## ⚠️ Security & Ethical Use

This tool is designed for **authorized security testing and legitimate system administration only**.

- Only use against systems you own or have explicit written permission to test.
- Do not expose the backend to the public internet without proper TLS, authentication, and firewall rules.
- Change `JWT_SECRET` and default credentials before any non-local use.
- All actions are audit-logged. Review logs regularly.

## 🗺 Roadmap

- [x] Project scaffold (FastAPI + React)
- [x] JWT authentication & role-based access
- [x] Target management CRUD & service parsing
- [x] Metasploit RPC integration (modules, exploits, jobs, sessions, auto `multi/handler`)
- [x] Live WebSocket Meterpreter console (multi-session tabs, history, tab-completion)
- [x] Real-time Nmap scan orchestration (profiles + WebSocket streaming)
- [x] Local / SSH / Auto execution mode
- [x] Visual attack path & session pivoting topology
- [x] Automated playbooks, loot vault, PTES notes/checklist, audit logs, `Ctrl+K` palette
- [x] Scheduled / recurring scans
- [x] Executive & Technical HTML/PDF reporting
- [x] Single-command PowerShell launcher (`start.ps1`)
- [x] Docker deployment

## 📄 License

MIT License. See `LICENSE` for details.
=======
# armitage-web
A full-stack security automation platform inspired by Armitage, built with **Python FastAPI** (backend) and **React + Vite** (frontend), with **Metasploit RPC API** integration for exploit orchestration, real-time Nmap scanning, visual network topology, and live session management.
>>>>>>> a601e28adc9bfa88a2ae7a4a778b153147d0e5ef
