import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

export default function SessionManager() {
  const navigate = useNavigate();
  const [sessions, setSessions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [activeId, setActiveId] = useState(null);
  const [command, setCommand] = useState('');
  const [consoleLog, setConsoleLog] = useState({});
  const [sending, setSending] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get('/msf/sessions');
      setSessions(r.data.sessions || {});
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
    const interval = setInterval(loadSessions, 5000);
    return () => clearInterval(interval);
  }, [loadSessions]);

  const handleStop = async (id) => {
    if (!window.confirm(`Kill session #${id}?`)) return;
    try {
      await api.post(`/msf/sessions/${id}/stop`);
      if (activeId === id) setActiveId(null);
      loadSessions();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const handleSendCommand = async (e) => {
    e.preventDefault();
    if (!activeId || !command.trim()) return;
    const cmd = command.trim();
    setCommand('');
    setSending(true);
    setConsoleLog((prev) => ({
      ...prev,
      [activeId]: `${prev[activeId] || ''}\n> ${cmd}\n`,
    }));
    try {
      const res = await api.post(`/msf/sessions/${activeId}/command`, { command: cmd });
      setConsoleLog((prev) => ({
        ...prev,
        [activeId]: `${prev[activeId] || ''}${res.data.output || '(no output)'}\n`,
      }));
    } catch (err) {
      setConsoleLog((prev) => ({
        ...prev,
        [activeId]: `${prev[activeId] || ''}[Error] ${err.response?.data?.detail || err.message}\n`,
      }));
    } finally {
      setSending(false);
    }
  };

  const allEntries = Object.entries(sessions);
  const meterpreterCount = allEntries.filter(([, info]) => (info?.type || '').toLowerCase() === 'meterpreter').length;
  const shellCount = allEntries.filter(([, info]) => (info?.type || '').toLowerCase() !== 'meterpreter').length;
  const uniqueHosts = new Set(
    allEntries.map(([, info]) => info?.target_host || info?.session_host || info?.tunnel_peer?.split(':')[0]).filter(Boolean)
  ).size;

  const entries = allEntries.filter(([id, info]) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    const target = (info?.target_host || info?.session_host || info?.tunnel_peer || '').toLowerCase();
    return (
      String(id).includes(q) ||
      target.includes(q) ||
      (info?.type || '').toLowerCase().includes(q) ||
      (info?.platform || '').toLowerCase().includes(q) ||
      (info?.info || info?.username || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">MSF Sessions</h1>
          <p className="text-xs text-gray-500">
            Monitor, interact with, pivot from, or terminate live Metasploit sessions. Auto-refreshes every 5s.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search host, type, ID..."
            className="border border-gray-300 rounded-md px-3 py-1.5 text-sm bg-white focus:outline-none focus:border-gray-500"
          />
          <button
            type="button"
            onClick={loadSessions}
            className="px-4 py-1.5 bg-gray-900 text-white rounded-md text-sm font-medium hover:bg-gray-800 transition"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Active Sessions', value: allEntries.length, color: 'text-emerald-600' },
          { label: 'Meterpreter', value: meterpreterCount, color: 'text-red-600' },
          { label: 'Shell / Other', value: shellCount, color: 'text-blue-600' },
          { label: 'Unique Hosts', value: uniqueHosts, color: 'text-gray-900' },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-gray-200 rounded-lg p-4 shadow-sm">
            <div className={`text-2xl font-bold ${k.color}`}>{k.value}</div>
            <div className="text-[11px] uppercase tracking-wider text-gray-500 mt-0.5">{k.label}</div>
          </div>
        ))}
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Sessions Table */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="bg-gray-50 border-b text-[11px] uppercase tracking-wider text-gray-500">
              <th className="p-3 text-left">Session</th>
              <th className="p-3 text-left">Type</th>
              <th className="p-3 text-left">Target Host</th>
              <th className="p-3 text-left">Info / User</th>
              <th className="p-3 text-left">Platform</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && allEntries.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-gray-500 text-sm">
                  Loading active sessions...
                </td>
              </tr>
            ) : entries.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-gray-500 text-sm">
                  {allEntries.length === 0
                    ? 'No active Metasploit sessions right now.'
                    : 'No sessions match your filter.'}
                </td>
              </tr>
            ) : (
              entries.map(([id, info]) => {
                const target = info?.target_host || info?.session_host || info?.tunnel_peer || '-';
                const isMeterpreter = (info?.type || '').toLowerCase() === 'meterpreter';
                const isSelected = activeId === id;
                return (
                  <tr
                    key={id}
                    className={`text-sm transition ${isSelected ? 'bg-emerald-50/60' : 'hover:bg-gray-50'}`}
                  >
                    <td className="p-3 font-mono font-bold text-gray-900">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        #{id}
                      </span>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold uppercase border ${
                          isMeterpreter
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {info?.type || 'shell'}
                      </span>
                    </td>
                    <td className="p-3 font-mono text-gray-900">{target}</td>
                    <td className="p-3 text-gray-600 truncate max-w-xs text-xs">
                      {info?.info || info?.username || '—'}
                    </td>
                    <td className="p-3 text-xs text-gray-600 font-mono">
                      {info?.platform || '—'}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => navigate(`/msf/session/${id}/console`, { state: { sessionId: id, type: info?.type || 'meterpreter' } })}
                          className="px-2.5 py-1 bg-gray-900 hover:bg-gray-800 text-white rounded text-xs font-medium transition"
                        >
                          Console
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveId(isSelected ? null : id)}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-medium transition"
                        >
                          {isSelected ? 'Hide' : 'Interact'}
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate('/msf/exploits', { state: { target, module: { type: 'post', name: '' } } })}
                          className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-xs font-medium transition"
                        >
                          Post
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStop(id)}
                          className="px-2.5 py-1 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded text-xs font-medium transition"
                        >
                          Kill
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Inline Quick Console */}
      {activeId && (
        <div className="bg-[#0a0d12] rounded-lg border border-gray-800 shadow-xl overflow-hidden">
          <div className="bg-gray-900 px-4 py-2 border-b border-gray-800 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80" />
              <span className="ml-2 text-emerald-400 font-mono text-xs font-semibold">
                Session #{activeId} — Quick Shell
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConsoleLog((prev) => ({ ...prev, [activeId]: '' }))}
                className="px-2 py-0.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => setActiveId(null)}
                className="px-2 py-0.5 text-[11px] bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded"
              >
                Close
              </button>
            </div>
          </div>
          <pre className="p-4 text-emerald-400 text-xs font-mono h-64 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {consoleLog[activeId] || `[*] Attached to session #${activeId}. Type a command below...`}
          </pre>
          <form onSubmit={handleSendCommand} className="px-4 py-3 bg-gray-900 border-t border-gray-800 flex gap-2">
            <input
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              placeholder="e.g. sysinfo, whoami, ls..."
              autoFocus
              className="flex-1 bg-gray-950 text-gray-100 placeholder-gray-600 border border-gray-700 rounded px-3 py-2 text-sm font-mono outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={sending}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold disabled:opacity-50 transition"
            >
              {sending ? 'Sending...' : 'Send'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
