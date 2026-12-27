import { useState, useEffect, useRef } from 'react';
import { Terminal } from 'xterm';
import 'xterm/css/xterm.css';

// Module-level persistent session so the SSH terminal and its output survive route changes
const session = {
  term: null,
  socket: null,
  el: null,
  status: 'Connecting...',
  connected: false,
  initializing: false,
  onStatusChange: null,
};

function updateStatus(status, connected) {
  session.status = status;
  session.connected = connected;
  if (session.onStatusChange) {
    session.onStatusChange(status, connected);
  }
}

function disposeSession() {
  if (session.socket) {
    session.socket.onopen = null;
    session.socket.onmessage = null;
    session.socket.onerror = null;
    session.socket.onclose = null;
    session.socket.close();
    session.socket = null;
  }
  if (session.term) {
    session.term.dispose();
    session.term = null;
  }
  if (session.el && session.el.parentNode) {
    session.el.parentNode.removeChild(session.el);
  }
  session.el = null;
  session.initializing = false;
  updateStatus('Disconnected', false);
}

async function initSession() {
  if (session.initializing || (session.term && session.socket && session.socket.readyState <= WebSocket.OPEN)) {
    return;
  }
  session.initializing = true;

  const el = document.createElement('div');
  el.style.width = '100%';
  el.style.height = '100%';
  session.el = el;

  const term = new Terminal({ cursorBlink: true, fontSize: 13 });
  session.term = term;
  term.open(el);

  updateStatus('Connecting...', false);

  try {
    const token = localStorage.getItem('token') || '';
    const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:8000';
    const wsBase = apiBase.replace(/^http/, 'ws');

    const res = await fetch(`${apiBase}/settings`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    const data = res.ok ? await res.json() : {};

    const sshHost = data.ssh_host || data.SSH_HOST || 'localhost';
    const sshUser = data.ssh_user || data.SSH_USER || 'kali';

    updateStatus(`Connecting to ${sshUser}@${sshHost}...`, false);

    const socket = new WebSocket(
      `${wsBase}/terminal/ws/${encodeURIComponent(sshHost)}?token=${encodeURIComponent(token)}`
    );
    session.socket = socket;

    socket.onopen = () => {
      updateStatus(`Connected to ${sshUser}@${sshHost}`, true);
      term.onData((input) => {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(input);
        }
      });
      term.write(`\r\n\x1b[32mConnected to ${sshUser}@${sshHost} SSH Terminal\x1b[0m\r\n`);
      term.focus();
      session.initializing = false;
    };

    socket.onmessage = (e) => {
      term.write(e.data);
    };

    socket.onerror = (e) => {
      updateStatus('WebSocket error', false);
      term.write(`\x1b[31mWebSocket error: ${e.message || 'Connection failed'}\x1b[0m\r\n`);
      session.initializing = false;
    };

    socket.onclose = () => {
      updateStatus('Disconnected', false);
      term.write(`\x1b[31mDisconnected from ${sshUser}@${sshHost}\x1b[0m\r\n`);
      session.initializing = false;
    };
  } catch (err) {
    updateStatus('Failed to load settings', false);
    term.write(`\x1b[31mError loading SSH settings: ${err.message}\x1b[0m\r\n`);
    session.initializing = false;
  }
}

export default function LiveTerminal() {
  const hostRef = useRef(null);
  const [status, setStatus] = useState(session.status);
  const [connected, setConnected] = useState(session.connected);

  useEffect(() => {
    session.onStatusChange = (nextStatus, nextConnected) => {
      setStatus(nextStatus);
      setConnected(nextConnected);
    };

    const mountTerminal = async () => {
      if (!session.term) {
        await initSession();
      }
      if (hostRef.current && session.el && session.el.parentNode !== hostRef.current) {
        hostRef.current.appendChild(session.el);
      }
      if (session.term) {
        session.term.focus();
      }
    };

    mountTerminal();

    return () => {
      // Detach DOM node without closing the WebSocket or disposing the Terminal
      if (session.onStatusChange) {
        session.onStatusChange = null;
      }
      if (session.el && hostRef.current && session.el.parentNode === hostRef.current) {
        hostRef.current.removeChild(session.el);
      }
    };
  }, []);

  const handleReconnect = async () => {
    disposeSession();
    await initSession();
    if (hostRef.current && session.el && session.el.parentNode !== hostRef.current) {
      hostRef.current.appendChild(session.el);
    }
    if (session.term) {
      session.term.focus();
    }
  };

  return (
    <div className="p-6 border border-gray-300 h-full bg-black overflow-hidden flex flex-col">
      <div className="flex justify-between items-center mb-2 border-b border-gray-600 pb-1 flex-shrink-0">
        <div className="flex items-center gap-2">
          <h1 className="text-white font-bold text-sm">SSH Terminal</h1>
          <span className={`text-xs px-2 py-0.5 rounded-full ${connected ? 'bg-green-600 text-white' : 'bg-red-600 text-white'}`}>
            {connected ? 'LIVE' : 'DISCONNECTED'}
          </span>
        </div>
        <button
          type="button"
          onClick={handleReconnect}
          className="text-gray-400 hover:text-white text-xs px-2"
        >
          Reconnect
        </button>
      </div>
      <div className="text-xs text-gray-400 mb-1 flex-shrink-0">{status}</div>
      <div ref={hostRef} className="flex-1 h-full" />
    </div>
  );
}
