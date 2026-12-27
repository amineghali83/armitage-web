import { useState, useEffect } from 'react';
import api from '../services/api';

export default function AuditLogs() {
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLogs = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/audit/logs');
      setLogs(res.data?.logs || []);
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const filtered = logs.filter((l) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      (l.action || '').toLowerCase().includes(q) ||
      (l.target || '').toLowerCase().includes(q) ||
      (l.details || '').toLowerCase().includes(q)
    );
  });

  const actionColor = (action = '') => {
    if (action.includes('error') || action.includes('timeout')) return 'bg-red-100 text-red-700 border-red-300';
    if (action.includes('scan')) return 'bg-blue-100 text-blue-700 border-blue-300';
    if (action.includes('session') || action.includes('msf')) return 'bg-purple-100 text-purple-700 border-purple-300';
    if (action.includes('ssh')) return 'bg-amber-100 text-amber-700 border-amber-300';
    return 'bg-gray-100 text-gray-700 border-gray-300';
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Audit Log &amp; Activity Feed</h1>
          <p className="text-xs text-gray-500">Live operator actions across scans, Metasploit, SSH, and settings.</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter action, target, details..."
            className="border border-gray-300 rounded px-3 py-1.5 text-sm bg-white"
          />
          <button
            type="button"
            onClick={loadLogs}
            className="bg-gray-900 text-white px-3 py-1.5 rounded text-sm hover:bg-gray-800"
          >
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
          {error}
        </div>
      )}

      <div className="bg-white border rounded-lg overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead>
            <tr className="bg-gray-100 border-b">
              <th className="p-2.5 text-left">Time</th>
              <th className="p-2.5 text-left">Action</th>
              <th className="p-2.5 text-left">Target</th>
              <th className="p-2.5 text-left">Details</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={4} className="p-4 text-center text-gray-500">Loading audit logs...</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={4} className="p-4 text-center text-gray-500">No audit entries found.</td></tr>
            ) : filtered.map((l) => (
              <tr key={l.id} className="border-b hover:bg-gray-50">
                <td className="p-2.5 font-mono text-gray-500 whitespace-nowrap">{l.created_at}</td>
                <td className="p-2.5">
                  <span className={`px-2 py-0.5 rounded border font-mono text-[10px] ${actionColor(l.action)}`}>
                    {l.action}
                  </span>
                </td>
                <td className="p-2.5 font-mono">{l.target || '—'}</td>
                <td className="p-2.5 font-mono text-gray-600 max-w-md truncate">{l.details || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
