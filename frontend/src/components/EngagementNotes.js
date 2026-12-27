import { useState, useEffect } from 'react';
import { useWorkspace } from '../context/WorkspaceContext';

const DEFAULT_CHECKLIST = [
  { id: 'ptes-1', phase: 'Recon', label: 'Identify live hosts & subnets' },
  { id: 'ptes-2', phase: 'Scanning', label: 'Run full TCP port & service version scan (-sV)' },
  { id: 'ptes-3', phase: 'Scanning', label: 'Check common UDP services' },
  { id: 'ptes-4', phase: 'Enumeration', label: 'Enumerate discovered web/SSH/SMB services' },
  { id: 'ptes-5', phase: 'Auth Testing', label: 'Test default or captured credentials' },
  { id: 'ptes-6', phase: 'Post-Exploitation', label: 'Collect system info, network routes, and loot' },
  { id: 'ptes-7', phase: 'Reporting', label: 'Export final HTML/PDF assessment report' },
];

export default function EngagementNotes() {
  const { workspace } = useWorkspace();
  const notesKey = `armitage_notes_${workspace}`;
  const checkKey = `armitage_checklist_${workspace}`;

  const [notes, setNotes] = useState('');
  const [checked, setChecked] = useState({});
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setNotes(localStorage.getItem(notesKey) || '');
    try {
      setChecked(JSON.parse(localStorage.getItem(checkKey) || '{}') || {});
    } catch {
      setChecked({});
    }
  }, [notesKey, checkKey]);

  const handleSaveNotes = () => {
    localStorage.setItem(notesKey, notes);
    setSavedMsg('Saved');
    setTimeout(() => setSavedMsg(''), 1500);
  };

  const toggleItem = (id) => {
    const next = { ...checked, [id]: !checked[id] };
    setChecked(next);
    localStorage.setItem(checkKey, JSON.stringify(next));
  };

  const completed = DEFAULT_CHECKLIST.filter((c) => checked[c.id]).length;
  const pct = Math.round((completed / DEFAULT_CHECKLIST.length) * 100);

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Engagement Notes &amp; Checklist</h1>
        <p className="text-xs text-gray-500">
          Workspace: <span className="font-mono font-semibold">{workspace}</span> · Track manual findings and PTES testing progress.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Checklist */}
        <div className="bg-white border rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">PTES Testing Checklist</h2>
            <span className="text-xs font-mono text-gray-600">
              {completed}/{DEFAULT_CHECKLIST.length} ({pct}%)
            </span>
          </div>
          <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
            <div className="bg-emerald-500 h-2 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <div className="space-y-2">
            {DEFAULT_CHECKLIST.map((item) => (
              <label
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded border hover:bg-gray-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={!!checked[item.id]}
                  onChange={() => toggleItem(item.id)}
                  className="h-4 w-4 text-emerald-600 rounded"
                />
                <span className="px-1.5 py-0.5 text-[10px] font-mono uppercase rounded bg-gray-100 text-gray-600 border">
                  {item.phase}
                </span>
                <span className={`text-sm ${checked[item.id] ? 'line-through text-gray-400' : 'text-gray-800'}`}>
                  {item.label}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Notes */}
        <div className="bg-white border rounded-lg p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Operator Notes</h2>
            <div className="flex items-center gap-2">
              {savedMsg && <span className="text-xs text-emerald-600 font-medium">{savedMsg}</span>}
              <button
                type="button"
                onClick={handleSaveNotes}
                className="bg-gray-900 hover:bg-gray-800 text-white px-3 py-1 rounded text-xs"
              >
                Save Notes
              </button>
            </div>
          </div>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Record hypotheses, key observations, target credentials, pivot notes..."
            className="flex-1 min-h-[280px] border rounded p-3 text-sm font-mono focus:outline-none focus:border-gray-500"
          />
        </div>
      </div>
    </div>
  );
}
