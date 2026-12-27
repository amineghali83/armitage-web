import { useState, useEffect } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';

const LOOT_TYPES = ['Credential', 'Hash', 'File', 'Command Output', 'Note'];
const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'];

export default function LootVault() {
  const { workspace } = useWorkspace();
  const storageKey = `armitage_loot_${workspace}`;

  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('');
  const [form, setForm] = useState({
    host: '',
    type: 'Credential',
    severity: 'high',
    title: '',
    data: '',
  });

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      setItems(Array.isArray(saved) ? saved : []);
    } catch {
      setItems([]);
    }
  }, [storageKey]);

  const persist = (next) => {
    setItems(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!form.title.trim() && !form.data.trim()) return;
    const entry = {
      id: Date.now().toString(),
      ...form,
      host: form.host.trim() || 'general',
      createdAt: new Date().toLocaleString(),
    };
    persist([entry, ...items]);
    setForm({ ...form, title: '', data: '' });
  };

  const handleDelete = (id) => {
    persist(items.filter((i) => i.id !== id));
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `loot-${workspace}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sevCls = (s) => {
    if (s === 'critical') return 'bg-red-100 text-red-800 border-red-300';
    if (s === 'high') return 'bg-orange-100 text-orange-800 border-orange-300';
    if (s === 'medium') return 'bg-yellow-100 text-yellow-800 border-yellow-300';
    if (s === 'low') return 'bg-blue-100 text-blue-800 border-blue-300';
    return 'bg-gray-100 text-gray-700 border-gray-300';
  };

  const filtered = items.filter((i) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      i.host.toLowerCase().includes(q) ||
      i.type.toLowerCase().includes(q) ||
      i.title.toLowerCase().includes(q) ||
      i.data.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Loot &amp; Evidence Vault</h1>
          <p className="text-xs text-gray-500">
            Workspace: <span className="font-mono font-semibold">{workspace}</span> · Store captured credentials, hashes, files, and command outputs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter loot..."
            className="border border-gray-300 rounded px-3 py-1.5 text-sm bg-white"
          />
          <button
            type="button"
            onClick={handleExport}
            disabled={items.length === 0}
            className="bg-gray-900 text-white px-3 py-1.5 rounded text-sm disabled:opacity-50"
          >
            Export JSON
          </button>
        </div>
      </div>

      <form onSubmit={handleAdd} className="bg-white p-4 rounded-lg border border-gray-200 grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          value={form.host}
          onChange={(e) => setForm({ ...form, host: e.target.value })}
          placeholder="Host (e.g. 192.168.1.10)"
          className="border rounded px-3 py-2 text-sm font-mono"
        />
        <select
          value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value })}
          className="border rounded px-3 py-2 text-sm bg-white"
        >
          {LOOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select
          value={form.severity}
          onChange={(e) => setForm({ ...form, severity: e.target.value })}
          className="border rounded px-3 py-2 text-sm bg-white capitalize"
        >
          {SEVERITIES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
          placeholder="Title (e.g. Admin SSH Creds)"
          className="border rounded px-3 py-2 text-sm"
        />
        <textarea
          value={form.data}
          onChange={(e) => setForm({ ...form, data: e.target.value })}
          placeholder="Captured secret, hash, path, or output..."
          rows={2}
          className="md:col-span-3 border rounded px-3 py-2 text-sm font-mono"
        />
        <button
          type="submit"
          className="bg-red-600 hover:bg-red-700 text-white rounded px-4 py-2 text-sm font-semibold"
        >
          Add to Vault
        </button>
      </form>

      <div className="space-y-3">
        {filtered.length === 0 ? (
          <div className="p-6 text-center text-gray-500 bg-white border rounded-lg text-sm">
            No loot items yet.
          </div>
        ) : filtered.map((item) => (
          <div key={item.id} className="bg-white border rounded-lg p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${sevCls(item.severity)}`}>
                  {item.severity}
                </span>
                <span className="px-2 py-0.5 rounded bg-gray-100 border text-[10px] font-mono">
                  {item.type}
                </span>
                <span className="font-mono text-xs font-bold text-gray-900">{item.host}</span>
                {item.title && <span className="text-sm font-semibold text-gray-800">— {item.title}</span>}
              </div>
              <div className="flex items-center gap-3 text-xs text-gray-400">
                <span>{item.createdAt}</span>
                <button onClick={() => handleDelete(item.id)} className="text-red-600 hover:underline">
                  Delete
                </button>
              </div>
            </div>
            {item.data && (
              <pre className="bg-gray-950 text-emerald-400 p-3 rounded text-xs font-mono overflow-x-auto whitespace-pre-wrap">
                {item.data}
              </pre>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
