import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

export default function TargetDashboard() {
  const navigate = useNavigate();
  const [targets, setTargets] = useState([]);
  const [latestScans, setLatestScans] = useState({});
  const [attacksModal, setAttacksModal] = useState(null);
  const [attackFilter, setAttackFilter] = useState('all');
  const [attackQuery, setAttackQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [host, setHost] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [adding, setAdding] = useState(false);

  const fetchTargets = useCallback(async () => {
    setLoading(true);
    try {
      const [targetsRes, scansRes] = await Promise.all([
        api.get('/targets'),
        api.get('/scan/results').catch(() => ({ data: { scans: [] } })),
      ]);
      setTargets(Array.isArray(targetsRes.data) ? targetsRes.data : []);
      const map = {};
      for (const s of scansRes.data?.scans || []) {
        if (s.target && s.target !== 'unknown' && !map[s.target]) {
          map[s.target] = s.id;
        }
      }
      setLatestScans(map);
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTargets();
  }, [fetchTargets]);

  const handleAdd = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const trimmedHost = host.trim();
    if (!trimmedHost) {
      setError('Please enter a host or IP address.');
      return;
    }
    setAdding(true);
    try {
      const res = await api.post('/targets', { host: trimmedHost });
      if (res.data && res.data.id) {
        setTargets((prev) => [...prev, res.data]);
      } else {
        await fetchTargets();
      }
      setHost('');
      setSuccess(`Target ${trimmedHost} saved.`);
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (id, targetHost) => {
    if (!window.confirm(`Delete target ${targetHost}?`)) return;
    setError('');
    setSuccess('');
    try {
      await api.delete(`/targets/${id}`);
      setTargets((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    }
  };

  const handleLaunchScan = (targetHost) => {
    navigate('/scan', { state: { target: targetHost } });
  };

  const handleFindAttacks = async (targetObj) => {
    setAttackFilter('all');
    setAttackQuery('');
    setAttacksModal({ target: targetObj.host, loading: true, attacks: [], error: '' });
    try {
      const res = await api.get(`/targets/${targetObj.id}/attacks`);
      setAttacksModal({
        target: targetObj.host,
        loading: false,
        attacks: res.data.attacks || [],
        error: '',
      });
    } catch (err) {
      setAttacksModal({
        target: targetObj.host,
        loading: false,
        attacks: [],
        error: err.response?.data?.detail || err.message,
      });
    }
  };

  const filteredAttacks = (attacksModal?.attacks || []).filter((a) => {
    const t = (a.type || '').toLowerCase();
    const matchTab =
      attackFilter === 'all' ||
      (attackFilter === 'exploit' && t.startsWith('exploit')) ||
      (attackFilter === 'auxiliary' && t === 'auxiliary') ||
      (attackFilter === 'other' && !t.startsWith('exploit') && t !== 'auxiliary');
    const q = attackQuery.trim().toLowerCase();
    const matchQuery = !q || a.name.toLowerCase().includes(q) || a.service.toLowerCase().includes(q) || String(a.port).includes(q);
    return matchTab && matchQuery;
  });

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-end mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Targets</h1>
          <p className="text-sm text-gray-500">Save host addresses and launch scans directly</p>
        </div>
        <button
          type="button"
          onClick={fetchTargets}
          className="text-blue-600 hover:underline text-sm"
        >
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
          {error}
        </div>
      )}
      {success && (
        <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded text-sm">
          {success}
        </div>
      )}

      <form onSubmit={handleAdd} className="mb-6 flex gap-3 bg-gray-50 p-4 rounded border border-gray-200">
        <input
          name="host"
          placeholder="Host / IP address *"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          required
          className="flex-1 border border-gray-300 p-2 rounded text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <button
          type="submit"
          disabled={adding}
          className="bg-blue-600 text-white px-5 py-2 rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50 transition"
        >
          {adding ? 'Saving...' : 'Save Target'}
        </button>
      </form>

      <div className="bg-white rounded border border-gray-200 overflow-x-auto">
        <table className="min-w-full">
          <thead>
            <tr className="border-b bg-gray-100 text-xs uppercase text-gray-600">
              <th className="p-3 text-left">Host</th>
              <th className="p-3 text-left">Status</th>
              <th className="p-3 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="p-4 text-center text-gray-500 text-sm" colSpan={3}>
                  Loading targets...
                </td>
              </tr>
            ) : targets.length === 0 ? (
              <tr>
                <td className="p-4 text-center text-gray-500 text-sm" colSpan={3}>
                  No targets added yet.
                </td>
              </tr>
            ) : (
              targets.map((t) => (
                <tr key={t.id} className="border-b last:border-b-0 hover:bg-gray-50 text-sm">
                  <td className="p-3 font-medium text-gray-800">{t.host}</td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 rounded text-xs ${
                        t.status === 'active'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {t.status || 'active'}
                    </span>
                  </td>
                  <td className="p-3 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleLaunchScan(t.host)}
                      className="px-2.5 py-1 bg-blue-600 text-white rounded text-xs hover:bg-blue-700 transition"
                    >
                      Scan
                    </button>
                    {latestScans[t.host] && (
                      <>
                        <button
                          type="button"
                          onClick={() => navigate(`/scan/result/${latestScans[t.host]}`)}
                          className="px-2.5 py-1 bg-green-600 text-white rounded text-xs hover:bg-green-700 transition"
                        >
                          View Result
                        </button>
                        <button
                          type="button"
                          onClick={() => handleFindAttacks(t)}
                          className="px-2.5 py-1 bg-red-600 text-white rounded text-xs hover:bg-red-700 transition"
                        >
                          Find Attacks
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDelete(t.id, t.host)}
                      className="text-red-600 hover:underline text-xs"
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {attacksModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-3xl w-full max-h-[85vh] flex flex-col">
            <div className="p-4 border-b flex justify-between items-center">
              <div>
                <h2 className="font-bold text-gray-800">Find Attacks: {attacksModal.target}</h2>
                {!attacksModal.loading && !attacksModal.error && (
                  <p className="text-xs text-gray-500">{filteredAttacks.length} of {attacksModal.attacks.length} matching modules</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setAttacksModal(null)}
                className="text-gray-500 hover:text-red-600 text-sm"
              >
                Close
              </button>
            </div>
            {!attacksModal.loading && !attacksModal.error && attacksModal.attacks.length > 0 && (
              <div className="px-4 py-2 border-b bg-gray-50 flex flex-wrap items-center gap-2">
                {['all', 'exploit', 'auxiliary', 'other'].map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setAttackFilter(tab)}
                    className={`px-2.5 py-1 rounded text-xs capitalize transition ${
                      attackFilter === tab
                        ? 'bg-red-600 text-white'
                        : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
                <input
                  value={attackQuery}
                  onChange={(e) => setAttackQuery(e.target.value)}
                  placeholder="Filter by module, service, or port..."
                  className="ml-auto border border-gray-300 rounded px-2.5 py-1 text-xs w-56 outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            )}
            <div className="p-4 overflow-y-auto">
              {attacksModal.loading ? (
                <p className="text-sm text-gray-500">Matching Metasploit modules against open services...</p>
              ) : attacksModal.error ? (
                <p className="text-sm text-red-600">{attacksModal.error}</p>
              ) : filteredAttacks.length === 0 ? (
                <p className="text-sm text-gray-500">No matching attacks found.</p>
              ) : (
                <ul className="divide-y">
                  {filteredAttacks.map((a, idx) => (
                    <li key={idx} className="py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 flex-shrink-0">
                          :{a.port} {a.service}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-semibold uppercase text-[10px] flex-shrink-0 ${
                            (a.type || '').startsWith('exploit')
                              ? 'bg-red-100 text-red-700'
                              : a.type === 'auxiliary'
                              ? 'bg-blue-100 text-blue-700'
                              : 'bg-gray-100 text-gray-700'
                          }`}
                        >
                          {a.type}
                        </span>
                        <span className="font-mono text-gray-800 truncate">{a.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAttacksModal(null);
                          navigate('/msf/exploits', {
                            state: {
                              target: attacksModal.target,
                              module: { type: a.type, name: a.name },
                            },
                          });
                        }}
                        className="px-2.5 py-1 bg-blue-600 text-white rounded hover:bg-blue-700 flex-shrink-0"
                      >
                        Use
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
