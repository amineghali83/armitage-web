import { useState, useEffect, useRef } from 'react'; import api from '../services/api'; import { useNavigate, useParams } from 'react-router-dom';
import SessionFileExplorer from './SessionFileExplorer';

const METERPRETER_COMMANDS = [
  'sysinfo', 'getuid', 'ipconfig', 'ifconfig', 'shell', 'background', 'exit',
  'ps', 'download', 'upload', 'screenshot', 'arp', 'netstat', 'route',
  'hashdump', 'pwd', 'ls', 'cd', 'cat', 'whoami', 'uname', 'help', 'getpid',
  'getsystem', 'migrate', 'clear', 'execute', 'idletime', 'reboot', 'shutdown',
];

export default function MeterpreterShellConsole() {
  const navigate = useNavigate();
  const { id } = useParams();
  const sessionId = id;

  const [allSessions, setAllSessions] = useState({});
  const [sessionInfo, setSessionInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [consoleLog, setConsoleLog] = useState('');
  const [command, setCommand] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [showExplorer, setShowExplorer] = useState(false);
  const wsRef = useRef(null);
  const consoleRef = useRef(null);
  const bannerShownRef = useRef(false);

  // Reset per-session state when switching session tabs
  useEffect(() => {
    bannerShownRef.current = false;
    setConsoleLog('');
    setCommand('');
    setHistoryIndex(-1);
    try {
      const saved = JSON.parse(localStorage.getItem(`msf_history_${sessionId}`) || '[]');
      setHistory(Array.isArray(saved) ? saved : []);
    } catch {
      setHistory([]);
    }
  }, [sessionId]);

  const scrollToBottom = () => {
    if (consoleRef.current) consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
  };

  const appendLog = (text) => {
    setConsoleLog((prev) => prev + text + '\n');
    setTimeout(scrollToBottom, 50);
  };

  useEffect(() => {
    if (!sessionId) {
      setError('No session ID provided');
      setLoading(false);
      return;
    }
    loadSession();

    // Try WebSocket connection for real-time shell
    const token = localStorage.getItem('token') || '';
    const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:8000';
    const wsBase = process.env.REACT_APP_WS_URL || apiBase.replace(/^http/, 'ws');
    const wsUrl = `${wsBase}/msf/sessions/ws/${encodeURIComponent(sessionId)}?token=${encodeURIComponent(token)}`;
    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => setWsConnected(false);
      ws.onmessage = (event) => appendLog(event.data);
      ws.onerror = () => setWsConnected(false);
    } catch (e) {
      setWsConnected(false);
    }

    const interval = setInterval(loadSession, 5000);
    return () => {
      clearInterval(interval);
      if (wsRef.current) wsRef.current.close();
    };
  }, [sessionId]);

  const loadSession = async () => {
    try {
      const res = await api.get('/msf/sessions');
      const sessions = res.data.sessions || {};
      setAllSessions(sessions);
      setSessionInfo(sessions[sessionId] || {});
      if (!bannerShownRef.current) {
        bannerShownRef.current = true;
        appendLog(`[*] Meterpreter session ${sessionId} attached`);
        appendLog(`[*] Type 'help' for available commands`);
        appendLog(`meterpreter > `);
      }
    } catch (err) {
      setError(`Failed to load session: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const sendCommand = async (cmd) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;
    setCommand('');
    setHistoryIndex(-1);
    setHistory((prev) => {
      const next = prev[0] === trimmed ? prev : [trimmed, ...prev].slice(0, 100);
      try {
        localStorage.setItem(`msf_history_${sessionId}`, JSON.stringify(next));
      } catch {}
      return next;
    });
    appendLog(`meterpreter > ${cmd}`);

    try {
      if (wsRef.current && wsConnected) {
        wsRef.current.send(cmd + '\n');
      } else {
        const res = await api.post(`/msf/sessions/${sessionId}/command`, { command: cmd });
        const output = res.data?.output || '(no output)';
        appendLog(output);
      }
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      appendLog(`[-] Error: ${msg}`);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    sendCommand(command);
  };

  const handleQuickCmd = (cmd) => setCommand(cmd);

  const handleBack = () => navigate('/msf/sessions');

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-gray-950 text-gray-300 p-6">
        <div className="animate-spin rounded-full h-8 w-8 border-2 border-gray-700 border-t-emerald-500 mb-3" />
        <p className="text-sm font-mono">Loading session {sessionId}...</p>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-gray-950 text-gray-100 p-4 gap-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-900 border border-gray-800 rounded-lg px-4 py-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-sm flex-shrink-0">
            &gt;_
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-white truncate">
                Meterpreter Console
              </h1>
              <span className="px-2 py-0.5 rounded bg-gray-800 border border-gray-700 text-[11px] font-mono text-gray-300">
                #{sessionId}
              </span>
              <span className="px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/30 text-[11px] font-mono text-blue-300 uppercase">
                {sessionInfo?.type || 'meterpreter'}
              </span>
            </div>
            <p className="text-xs font-mono text-gray-400 truncate">
              {sessionInfo?.target_host || sessionInfo?.session_host || 'unknown host'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold border flex items-center gap-1.5 ${
              wsConnected
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${wsConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            {wsConnected ? 'LIVE' : 'POLLING'}
          </span>
          <button
            type="button"
            onClick={() => setShowExplorer(true)}
            className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 rounded-md text-xs font-semibold transition"
          >
            📁 File Explorer
          </button>
          <button
            type="button"
            onClick={handleBack}
            className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 rounded-md text-xs transition"
          >
            ← Sessions
          </button>
        </div>
      </div>

      {Object.keys(allSessions).length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-mono uppercase text-gray-500 flex-shrink-0">
            Sessions:
          </span>
          {Object.entries(allSessions).map(([sid, info]) => {
            const active = String(sid) === String(sessionId);
            const host = info?.session_host || info?.target_host || 'unknown';
            return (
              <button
                key={sid}
                type="button"
                onClick={() => navigate(`/msf/session/${sid}/console`)}
                className={`px-3 py-1 rounded-md text-xs font-mono border flex-shrink-0 transition ${
                  active
                    ? 'bg-emerald-600/20 border-emerald-500/60 text-emerald-300 font-semibold'
                    : 'bg-gray-900 border-gray-800 text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                }`}
              >
                #{sid} · {host}
              </button>
            );
          })}
        </div>
      )}

      {error && (
        <div className="px-4 py-2.5 bg-red-950/60 border border-red-800 text-red-300 rounded-lg text-xs font-mono">
          {error}
        </div>
      )}

      {/* Terminal Card */}
      <div className="flex-1 min-h-0 flex flex-col bg-[#0a0d12] rounded-lg border border-gray-800 shadow-xl overflow-hidden">
        {/* Title Bar */}
        <div className="bg-gray-900 px-4 py-2 border-b border-gray-800 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
            <span className="ml-2 text-xs text-gray-400 font-mono">
              session-{sessionId} — meterpreter
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigator.clipboard?.writeText(consoleLog)}
              className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 text-[11px] rounded transition"
            >
              Copy
            </button>
            <button
              type="button"
              onClick={() => setConsoleLog('meterpreter > ')}
              className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 text-[11px] rounded transition"
            >
              Clear
            </button>
          </div>
        </div>

        {/* Output Area */}
        <div
          ref={consoleRef}
          className="flex-1 min-h-[260px] p-4 overflow-y-auto font-mono text-[13px] leading-relaxed text-emerald-400 whitespace-pre-wrap selection:bg-emerald-500/30"
        >
          {consoleLog}
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSend}
          className="px-4 py-3 bg-gray-900 border-t border-gray-800 flex items-center gap-2.5 flex-shrink-0"
        >
          <span className="text-emerald-400 font-mono text-xs font-semibold whitespace-nowrap select-none">
            meterpreter &gt;
          </span>
          <input
            value={command}
            onChange={(e) => setCommand(e.target.value)}
            placeholder="Type a command..."
            disabled={!sessionId}
            autoFocus
            className="flex-1 bg-gray-950 text-gray-100 placeholder-gray-600 border border-gray-700 rounded-md px-3 py-2 text-sm focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500/40 font-mono"
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (history.length === 0) return;
                const nextIdx = Math.min(historyIndex + 1, history.length - 1);
                setHistoryIndex(nextIdx);
                setCommand(history[nextIdx]);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (historyIndex <= 0) {
                  setHistoryIndex(-1);
                  setCommand('');
                } else {
                  const nextIdx = historyIndex - 1;
                  setHistoryIndex(nextIdx);
                  setCommand(history[nextIdx]);
                }
              } else if (e.key === 'Tab') {
                e.preventDefault();
                const q = command.trim().toLowerCase();
                if (!q) return;
                const match = METERPRETER_COMMANDS.find((c) => c.startsWith(q));
                if (match) setCommand(match);
              }
            }}
          />
          <button
            type="submit"
            disabled={!sessionId || sending}
            className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-md text-xs font-semibold disabled:opacity-50 transition"
          >
            {sending ? 'Sending...' : 'Run'}
          </button>
        </form>

        {/* Quick Commands */}
        <div className="px-4 py-2.5 bg-gray-900/70 border-t border-gray-800 flex items-center gap-2 flex-wrap flex-shrink-0">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider font-semibold mr-1">
            Quick:
          </span>
          {[
            { cmd: 'sysinfo', desc: 'System info' },
            { cmd: 'getuid', desc: 'Current user' },
            { cmd: 'ipconfig', desc: 'Network config' },
            { cmd: 'shell', desc: 'System shell' },
            { cmd: 'background', desc: 'Background session' },
            { cmd: 'exit', desc: 'Close session' },
            { cmd: 'ps', desc: 'Process list' },
            { cmd: 'arp', desc: 'ARP table' },
            { cmd: 'netstat', desc: 'Network connections' },
            { cmd: 'route', desc: 'Routing table' },
            { cmd: 'hashdump', desc: 'Dump password hashes' },
            { cmd: 'pwd', desc: 'Print working dir' },
            { cmd: 'ls', desc: 'List files' },
            { cmd: 'download', desc: 'Download file' },
            { cmd: 'upload', desc: 'Upload file' },
            { cmd: 'screenshot', desc: 'Take screenshot' },
          ].map(({ cmd, desc }) => (
            <button
              key={cmd}
              type="button"
              onClick={() => handleQuickCmd(cmd)}
              title={desc}
              className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 hover:text-emerald-300 text-gray-300 border border-gray-700 rounded text-[11px] font-mono transition"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {showExplorer && (
        <SessionFileExplorer
          sessionId={sessionId}
          onClose={() => setShowExplorer(false)}
          onRunInConsole={(cmd) => {
            setShowExplorer(false);
            sendCommand(cmd);
          }}
        />
      )}
    </div>
  );
}
