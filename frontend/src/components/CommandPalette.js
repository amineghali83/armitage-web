import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';

const COMMANDS = [
  { label: 'Dashboard', path: '/', group: 'Navigation' },
  { label: 'Targets Dashboard', path: '/targets', group: 'Navigation' },
  { label: 'Network Topology', path: '/topology', group: 'Navigation' },
  { label: 'Scan Orchestration', path: '/scan', group: 'Navigation' },
  { label: 'Scheduled Scans', path: '/scheduled-scans', group: 'Navigation' },
  { label: 'Automated Playbooks', path: '/playbooks', group: 'Navigation' },
  { label: 'Metasploit Modules', path: '/msf/modules', group: 'Metasploit' },
  { label: 'Exploit Runner', path: '/msf/exploits', group: 'Metasploit' },
  { label: 'Sessions Manager', path: '/msf/sessions', group: 'Metasploit' },
  { label: 'Job Explorer', path: '/msf/jobs', group: 'Metasploit' },
  { label: 'MSF Console', path: '/msf/console', group: 'Metasploit' },
  { label: 'Loot & Evidence Vault', path: '/loot', group: 'Operations' },
  { label: 'Engagement Notes & Checklist', path: '/notes', group: 'Operations' },
  { label: 'Audit Logs', path: '/audit', group: 'Operations' },
  { label: 'Reports (HTML / PDF)', path: '/reports', group: 'Operations' },
  { label: 'SSH Terminal', path: '/terminal/127.0.0.1', group: 'Operations' },
  { label: 'Settings', path: '/settings', group: 'Operations' },
];

export default function CommandPalette() {
  const navigate = useNavigate();
  const { workspaces, setWorkspace } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  if (!open) return null;

  const q = query.trim().toLowerCase();
  const navMatches = COMMANDS.filter((c) => c.label.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  const wsMatches = workspaces.filter((w) => w.toLowerCase().includes(q) || 'workspace'.includes(q));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-start justify-center pt-24 px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg bg-gray-900 border border-gray-700 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Type a command, page, or workspace... (Esc to close)"
          className="w-full bg-gray-950 text-gray-100 placeholder-gray-500 px-4 py-3 text-sm font-mono border-b border-gray-800 focus:outline-none"
        />
        <div className="max-h-80 overflow-y-auto p-2 space-y-1">
          {navMatches.map((cmd) => (
            <button
              key={cmd.path}
              type="button"
              onClick={() => {
                navigate(cmd.path);
                setOpen(false);
              }}
              className="w-full text-left px-3 py-2 rounded hover:bg-gray-800 flex items-center justify-between text-sm text-gray-200"
            >
              <span>{cmd.label}</span>
              <span className="text-[10px] font-mono uppercase text-gray-500">{cmd.group}</span>
            </button>
          ))}
          {wsMatches.length > 0 && (
            <>
              <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-gray-500">
                Switch Workspace
              </div>
              {wsMatches.map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => {
                    setWorkspace(w);
                    setOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded hover:bg-gray-800 text-sm font-mono text-emerald-400"
                >
                  Workspace: {w}
                </button>
              ))}
            </>
          )}
          {navMatches.length === 0 && wsMatches.length === 0 && (
            <div className="p-4 text-center text-xs text-gray-500">No matching commands.</div>
          )}
        </div>
      </div>
    </div>
  );
}
