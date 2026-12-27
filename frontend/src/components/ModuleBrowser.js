import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../services/api';

export default function ModuleBrowser() {
  const navigate = useNavigate();
  const { type, name } = useParams();
  const [modules, setModules] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [detailsLoading, setDetailsLoading] = useState(false);

  useEffect(() => {
    api.get('/msf/modules').then((r) => {
      const list = r.data.modules || [];
      setModules(list);
      setFiltered(list);
    }).finally(() => setLoading(false));
  }, []);

  // Auto-load details when navigating via URL (e.g., from ScanResultViewer)
  useEffect(() => {
    if (type && name) {
      fetchDetails({ type, name });
    }
  }, [type, name]);

  useEffect(() => {
    let result = modules.filter((m) => {
      const matchSearch = m.name.toLowerCase().includes(search.toLowerCase());
      const matchCat = category === 'all' || m.type === category;
      return matchSearch && matchCat;
    });
    setFiltered(result);
  }, [search, category, modules]);

  const fetchDetails = async (module) => {
    setDetailsLoading(true);
    try {
      const res = await api.get(
        `/msf/modules/${encodeURIComponent(module.type)}/${encodeURIComponent(module.name)}/details`
      );
      setSelected(res.data);
    } catch (err) {
      console.error('Failed to load module details', err);
      setSelected(module);
    } finally {
      setDetailsLoading(false);
    }
  };

  const categories = ['all', 'exploits', 'auxiliary', 'payloads', 'encoders', 'nops', 'post'];

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Metasploit Modules</h1>
          <p className="text-gray-600">{filtered.length} modules loaded</p>
        </div>
        <button
          onClick={() => { setSelected(null); window.location.reload(); }}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700"
        >
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
        <div className="relative">
          <input
            type="text"
            placeholder="Search modules..."
            className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded focus:ring-2 focus:ring-blue-500 outline-none bg-white"
        >
          {categories.map((c) => (
            <option key={c} value={c}>{c.charAt(0).toUpperCase() + c.slice(1).replace(/s$/, '')}</option>
          ))}
        </select>
        <div className="col-span-2">
          <div className="flex gap-2">
            {categories.slice(1).map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`px-3 py-1 text-xs rounded border ${category === c ? 'bg-blue-100 text-blue-700 border-blue-500' : 'bg-white text-gray-600 border-gray-300'}`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Module List */}
      <div className="bg-white rounded shadow border border-gray-200 overflow-hidden">
        <table className="w-full text-left">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th className="px-4 py-3 font-semibold text-gray-700">Name</th>
              <th className="px-4 py-3 font-semibold text-gray-700">Type</th>
              <th className="px-4 py-3 font-semibold text-gray-700">Rank</th>
              <th className="px-4 py-3 font-semibold text-gray-700">Disclosure Date</th>
              <th className="px-4 py-3 font-semibold text-gray-700 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="p-4 text-center text-gray-500">Loading modules...</td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-4 text-center text-gray-500">No modules found</td>
              </tr>
            ) : (
              filtered.map((m) => (
                <tr
                  key={m.name}
                  className="border-b border-gray-100 hover:bg-gray-50 cursor-pointer group"
                  onClick={() => fetchDetails(m)}
                >
                  <td className="px-4 py-3">
                    <div className="font-medium text-gray-900">{m.name}</div>
                    <div className="text-xs text-gray-500">{m.fullname || ''}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      m.type === 'exploit' ? 'bg-red-100 text-red-700' :
                      m.type === 'auxiliary' ? 'bg-blue-100 text-blue-700' :
                      m.type === 'payload' ? 'bg-green-100 text-green-700' :
                      'bg-gray-100 text-gray-700'
                    }`}>
                      {m.type}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{m.rank || 'normal'}</td>
                  <td className="px-4 py-3 text-gray-600">{m.disclosure_date || '—'}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={(e) => { e.stopPropagation(); fetchDetails(m); }}
                      className="text-blue-600 text-sm hover:underline"
                    >
                      Details
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Module Details Panel */}
      {selected && (
        <div className="fixed inset-0 z-50 flex" onClick={(e) => { if (e.target === e.currentTarget) setSelected(null); }}>
          <div className="absolute inset-0 bg-black opacity-50 backdrop-blur-sm" onClick={() => setSelected(null)} />
          <div className="relative w-full max-w-4xl bg-white rounded-lg shadow-2xl border border-gray-200 m-4 max-h-[90vh] flex flex-col">
            <div className="flex justify-between items-center p-6 border-b border-gray-100">
              <h2 className="text-xl font-bold text-gray-900">{selected.name}</h2>
              <button
                onClick={() => setSelected(null)}
                className="text-gray-500 hover:text-gray-900"
              >
                ✕
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Type</p>
                  <p className="text-gray-900">{selected.type}</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Rank</p>
                  <p className="text-gray-900">{selected.rank || 'normal'}</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Disclosure Date</p>
                  <p className="text-gray-900">{selected.disclosure_date || '—'}</p>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Full Name</p>
                  <p className="text-gray-900 break-all">{selected.fullname || '—'}</p>
                </div>
              </div>

              {selected.description && (
                <div className="mb-6">
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Description</p>
                  <p className="text-gray-700 whitespace-pre-line">{selected.description}</p>
                </div>
              )}

              {selected.license && (
                <div className="mb-6">
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">License</p>
                  <p className="text-gray-700">{selected.license}</p>
                </div>
              )}

              {selected.references && selected.references.length > 0 && (
                <div className="mb-6">
                  <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">References</p>
                  <ul className="list-disc pl-5 space-y-1 text-gray-700">
                    {selected.references.map((ref, i) => (
                      <li key={i}>{ref}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="mt-8 flex gap-3">
                <button
                  onClick={() => {
                    setSelected(null);
                    navigate('/msf/exploits', { state: { module: selected } });
                  }}
                  className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                >
                  Use Module
                </button>
                <button
                  onClick={() => setSelected(null)}
                  className="px-6 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
