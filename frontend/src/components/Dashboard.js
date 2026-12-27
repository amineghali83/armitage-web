import { useState, useEffect } from 'react';
import api from '../services/api';

export default function Dashboard() {
  const [stats, setStats] = useState({
    targets: 0,
    scans: 0,
    sessions: 0,
    msfConnected: false,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      api.get('/targets').then((r) => setStats((s) => ({ ...s, targets: r.data.length }))),
      api.get('/scan/results').then((r) => setStats((s) => ({ ...s, scans: r.data.scans?.length || 0 }))),
      api.get('/msf/sessions')
        .then((r) => setStats((s) => ({ ...s, sessions: Object.keys(r.data.sessions || {}).length })))
        .catch(() => {}),
      api.get('/msf/version')
        .then(() => setStats((s) => ({ ...s, msfConnected: true })))
        .catch(() => setStats((s) => ({ ...s, msfConnected: false }))),
    ]).finally(() => setLoading(false));
  }, []);

  return (
    <div className="p-6">
      <div className="flex justify-between items-end mb-8">
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <button
          onClick={() => window.location.reload()}
          className="text-blue-600 hover:underline text-sm"
        >
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-4 rounded border shadow-sm">
          <div className="text-gray-500 text-sm">Targets</div>
          <div className="text-3xl font-bold">{stats.targets}</div>
        </div>
        <div className="bg-white p-4 rounded border shadow-sm">
          <div className="text-gray-500 text-sm">Scans</div>
          <div className="text-3xl font-bold">{stats.scans}</div>
        </div>
        <div className="bg-white p-4 rounded border shadow-sm">
          <div className="text-gray-500 text-sm">MSF Sessions</div>
          <div className="text-3xl font-bold">{stats.sessions}</div>
        </div>
        <div className="bg-white p-4 rounded border shadow-sm">
          <div className="text-gray-500 text-sm">Metasploit RPC</div>
          <div className={`text-3xl font-bold ${stats.msfConnected ? 'text-green-600' : 'text-red-600'}`}>
            {stats.msfConnected ? 'Online' : 'Offline'}
          </div>
        </div>
      </div>

      {loading && <p className="text-gray-500">Loading...</p>}
    </div>
  );
}
