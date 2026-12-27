import { useState, useEffect } from 'react';
import api from '../services/api';
import { useWorkspace } from '../context/WorkspaceContext';

const INTERVALS = [
  { label: 'Every 15 min', minutes: 15 },
  { label: 'Every 30 min', minutes: 30 },
  { label: 'Hourly', minutes: 60 },
  { label: 'Every 6 hours', minutes: 360 },
  { label: 'Daily', minutes: 1440 },
];

export default function ScheduledScans() {
  const { workspace } = useWorkspace();
  const storageKey = `armitage_schedules_${workspace}`;

  const [schedules, setSchedules] = useState([]);
  const [form, setForm] = useState({
    target: '',
    args: '-T4 -F',
    intervalMinutes: 60,
    enabled: true,
  });
  const [runningId, setRunningId] = useState(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      setSchedules(Array.isArray(saved) ? saved : []);
    } catch {
      setSchedules([]);
    }
  }, [storageKey]);

  const persist = (next) => {
    setSchedules(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {}
  };

  const handleAdd = (e) => {
    e.preventDefault();
    if (!form.target.trim()) return;
    const entry = {
      id: Date.now().toString(),
      target: form.target.trim(),
      args: form.args.trim() || '-sV',
      intervalMinutes: Number(form.intervalMinutes) || 60,
      enabled: true,
      lastRun: null,
      lastStatus: 'never',
    };
    persist([entry, ...schedules]);
    setForm({ ...form, target: '' });
  };

  const runNow = async (sched) => {
    setRunningId(sched.id);
    try {
      await api.post('/scan/run', { target: sched.target, arguments: sched.args });
      persist(
        schedules.map((s) =>
          s.id === sched.id
            ? { ...s, lastRun: new Date().toLocaleString(), lastStatus: 'completed' }
            : s
        )
      );
    } catch (err) {
      persist(
        schedules.map((s) =>
          s.id === sched.id
            ? { ...s, lastRun: new Date().toLocaleString(), lastStatus: `error: ${err.message}` }
            : s
        )
      );
    } finally {
      setRunningId(null);
    }
  };

  const toggle = (id) => {
    persist(schedules.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)));
  };

  const remove = (id) => {
    persist(schedules.filter((s) => s.id !== id));
  };

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Scheduled / Recurring Scans</h1>
        <p className="text-xs text-gray-500">
          Workspace: <span className="font-mono font-semibold">{workspace}</span> · Manage recurring Nmap jobs and trigger them on demand.
        </p>
      </div>

      <form onSubmit={handleAdd} className="bg-white p-4 rounded-lg border border-gray-200 grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          value={form.target}
          onChange={(e) => setForm({ ...form, target: e.target.value })}
          placeholder="Target host or CIDR"
          className="border rounded px-3 py-2 text-sm font-mono"
        />
        <input
          value={form.args}
          onChange={(e) => setForm({ ...form, args: e.target.value })}
          placeholder="Nmap args (e.g. -T4 -F)"
          className="border rounded px-3 py-2 text-sm font-mono"
        />
        <select
          value={form.intervalMinutes}
          onChange={(e) => setForm({ ...form, intervalMinutes: e.target.value })}
          className="border rounded px-3 py-2 text-sm bg-white"
        >
          {INTERVALS.map((i) => <option key={i.minutes} value={i.minutes}>{i.label}</option>)}
        </select>
        <button
          type="submit"
          className="bg-blue-600 hover:bg-blue-700 text-white rounded px-4 py-2 text-sm font-semibold"
        >
          Add Schedule
        </button>
      </form>

      <div className="bg-white border rounded-lg overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead>
            <tr className="bg-gray-100 border-b">
              <th className="p-2.5 text-left">Target</th>
              <th className="p-2.5 text-left">Arguments</th>
              <th className="p-2.5 text-left">Interval</th>
              <th className="p-2.5 text-left">Last Run</th>
              <th className="p-2.5 text-left">Status</th>
              <th className="p-2.5 text-left">Actions</th>
            </tr>
          </thead>
          <tbody>
            {schedules.length === 0 ? (
              <tr><td colSpan={6} className="p-4 text-center text-gray-500">No scheduled scans yet.</td></tr>
            ) : schedules.map((s) => (
              <tr key={s.id} className="border-b hover:bg-gray-50">
                <td className="p-2.5 font-mono font-semibold">{s.target}</td>
                <td className="p-2.5 font-mono">{s.args}</td>
                <td className="p-2.5">{s.intervalMinutes} min</td>
                <td className="p-2.5 text-gray-500">{s.lastRun || '—'}</td>
                <td className="p-2.5 font-mono">{s.lastStatus}</td>
                <td className="p-2.5 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => runNow(s)}
                    disabled={runningId === s.id}
                    className="text-blue-600 hover:underline font-medium disabled:opacity-50"
                  >
                    {runningId === s.id ? 'Running...' : 'Run Now'}
                  </button>
                  <button
                    type="button"
                    onClick={() => toggle(s.id)}
                    className="text-gray-600 hover:underline"
                  >
                    {s.enabled ? 'Pause' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(s.id)}
                    className="text-red-600 hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
