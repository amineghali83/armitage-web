import { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../services/api';

const SCAN_PROFILES = [
  { label: 'Service Version (-sV)', args: '-sV' },
  { label: 'Quick Scan (-T4 -F)', args: '-T4 -F' },
  { label: 'Intense Scan (-T4 -A -v)', args: '-T4 -A -v' },
  { label: 'Intense + All TCP Ports (-p 1-65535 -T4 -A -v)', args: '-p 1-65535 -T4 -A -v' },
  { label: 'Intense, No Ping (-T4 -A -v -Pn)', args: '-T4 -A -v -Pn' },
  { label: 'Ping Sweep (-sn)', args: '-sn' },
  { label: 'Stealth SYN Scan (-sS -sV)', args: '-sS -sV' },
  { label: 'OS Detection (-O)', args: '-O' },
  { label: 'UDP Top Ports (-sU --top-ports 100)', args: '-sU --top-ports 100' },
  { label: 'Vuln Scripts (--script vuln)', args: '--script vuln' },
  { label: 'Default Scripts + Version (-sC -sV)', args: '-sC -sV' },
];

export default function ScanRunner() {
  const location = useLocation();
  const navigate = useNavigate();
  const [target, setTarget] = useState(location.state?.target || '');
  const [scanArgs, setScanArgs] = useState('-sV');
  const [profile, setProfile] = useState('-sV');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [scanHistory, setScanHistory] = useState([]);
  const [error, setError] = useState('');
  const [scanViaSSH, setScanViaSSH] = useState(false);
  const [consoleLog, setConsoleLog] = useState('');
  const consoleRef = useRef(null);
  const wsRef = useRef(null);

  useEffect(() => {
    api.get('/scan/results').then((r) => setScanHistory(r.data.scans || [])).catch(() => {});
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, []);

  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [consoleLog]);

  const handleScan = async (e) => {
    e.preventDefault();
    if (!target.trim()) {
      setError('Target host or CIDR is required');
      return;
    }
    setError('');
    setResult(null);
    setConsoleLog('');
    setLoading(true);

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }

    const token = localStorage.getItem('token') || '';
    const apiBase = process.env.REACT_APP_API_URL || 'http://localhost:8000';
    const wsBase = process.env.REACT_APP_WS_URL || apiBase.replace(/^http/, 'ws');
    const wsUrl = `${wsBase}/scan/ws?token=${encodeURIComponent(token)}`;

    try {
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({
          target: target.trim(),
          arguments: scanArgs,
          via_ssh: scanViaSSH,
        }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === 'output') {
            setConsoleLog((prev) => prev + msg.line);
          } else if (msg.type === 'error') {
            setError(msg.message);
            setConsoleLog((prev) => prev + `\n[-] Error: ${msg.message}\n`);
            setLoading(false);
          } else if (msg.type === 'done') {
            setConsoleLog((prev) => prev + `\n[+] Scan completed (exit code ${msg.returncode}, scan #${msg.scan_id})\n`);
            setLoading(false);
            api.get('/scan/results').then((r) => setScanHistory(r.data.scans || []));
          }
        } catch {
          setConsoleLog((prev) => prev + event.data);
        }
      };

      ws.onerror = () => {
        setError('WebSocket connection failed');
        setLoading(false);
      };

      ws.onclose = () => {
        setLoading(false);
        wsRef.current = null;
      };
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  const handleDeleteScan = async (id) => {
    if (!window.confirm(`Delete scan #${id}?`)) return;
    setError('');
    try {
      await api.delete(`/scan/results/${id}`);
      setScanHistory((prev) => prev.filter((s) => s.id !== id));
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const handleClearAllScans = async () => {
    if (!window.confirm('Clear all scan history?')) return;
    setError('');
    try {
      await api.delete('/scan/results');
      setScanHistory([]);
      setResult(null);
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  return (
    <div className="p-6">
      <div className="flex justify-between items-end mb-6">
        <h1 className="text-2xl font-bold">Scan Orchestration</h1>
        <button
          onClick={() => setScanViaSSH(!scanViaSSH)}
          className="text-sm text-blue-600 hover:underline"
        >
          {scanViaSSH ? 'via SSH (on)' : 'via SSH'}
        </button>
        {scanViaSSH && (
          <span className="text-xs text-orange-600 ml-2">(Scan will run via SSH - see Settings)</span>
        )}
        <button
          onClick={() => api.get('/scan/results').then((r) => setScanHistory(r.data.scans || []))}
          className="text-blue-600 hover:underline text-sm"
        >
          Refresh History
        </button>
      </div>

      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded">{error}</div>}

      <form onSubmit={handleScan} className="mb-6 grid grid-cols-1 md:grid-cols-4 gap-4 bg-gray-50 p-4 rounded border">
        <input
          placeholder="Target host or CIDR"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="border p-2 rounded"
        />
        <select
          value={profile}
          onChange={(e) => {
            const val = e.target.value;
            setProfile(val);
            if (val !== 'custom') setScanArgs(val);
          }}
          className="border p-2 rounded bg-white"
        >
          {SCAN_PROFILES.map((p) => (
            <option key={p.args} value={p.args}>
              {p.label}
            </option>
          ))}
          <option value="custom">Custom...</option>
        </select>
        <input
          placeholder="Nmap arguments (e.g. -sV)"
          value={scanArgs}
          onChange={(e) => {
            const val = e.target.value;
            setScanArgs(val);
            const match = SCAN_PROFILES.find((p) => p.args === val);
            setProfile(match ? match.args : 'custom');
          }}
          className="border p-2 rounded font-mono text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="bg-blue-600 text-white p-2 rounded disabled:opacity-50"
        >
          {loading ? 'Scanning...' : 'Run Nmap'}
        </button>
      </form>

      {(consoleLog || loading) && (
        <div className="mb-6 bg-[#0a0d12] rounded-lg border border-gray-800 overflow-hidden shadow">
          <div className="bg-gray-900 px-4 py-2 border-b border-gray-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`w-2 h-2 rounded-full ${loading ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500'}`} />
              <span className="text-xs font-mono text-gray-300">
                {loading ? 'Live Nmap Output...' : 'Nmap Console Log'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setConsoleLog('')}
              className="px-2 py-0.5 text-[11px] font-mono bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded"
            >
              Clear
            </button>
          </div>
          <pre
            ref={consoleRef}
            className="p-4 max-h-80 overflow-y-auto font-mono text-xs leading-relaxed text-emerald-400 whitespace-pre-wrap"
          >
            {consoleLog || 'Starting nmap...'}
          </pre>
        </div>
      )}

      {result && (
        <div className="mb-6 p-4 bg-gray-100 border rounded overflow-auto max-h-64">
          <h2 className="text-sm font-bold mb-2 text-gray-700">Last Scan Result</h2>
          <pre className="text-xs">{JSON.stringify(result, null, 2)}</pre>
        </div>
      )}

      <div className="mb-6">
        <div className="flex justify-between items-center mb-4">
          <h2 className="text-lg font-bold">Scan History</h2>
          <button
            type="button"
            onClick={handleClearAllScans}
            disabled={scanHistory.length === 0}
            className="px-3 py-1 bg-red-600 text-white rounded text-sm hover:bg-red-700 disabled:opacity-50 transition"
          >
            Clear All
          </button>
        </div>
        <table className="min-w-full border">
          <thead>
            <tr className="border-b bg-gray-100">
              <th className="p-2 text-left">ID</th>
              <th className="p-2 text-left">Target</th>
              <th className="p-2 text-left">Type</th>
              <th className="p-2 text-left">Status</th>
              <th className="p-2 text-left">Started</th>
              <th className="p-2 text-left">Result</th>
            </tr>
          </thead>
          <tbody>
            {scanHistory.map((s) => (
              <tr key={s.id} className="border-b hover:bg-gray-50">
                <td className="p-2 text-sm">{s.id}</td>
                <td className="p-2 text-sm">{s.target}</td>
                <td className="p-2 text-sm">{s.scan_type}</td>
                <td className="p-2 text-sm">{s.status}</td>
                <td className="p-2 text-sm">{s.started_at}</td>
                <td className="p-2 text-sm flex items-center gap-3">
                  <button
                    onClick={() => navigate(`/scan/result/${s.id}`)}
                    className="text-blue-600 hover:underline"
                  >
                    View
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteScan(s.id)}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {scanHistory.length === 0 && (
              <tr>
                <td className="p-4 text-center text-gray-500" colSpan={6}>
                  No scans yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
