import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

const DEFAULT_PLAYBOOKS = [
  {
    id: 'quick-recon',
    name: 'Quick Recon Pipeline',
    description: 'Fast port discovery followed by automatic Metasploit module matching.',
    steps: [
      { id: 's1', type: 'nmap', label: 'Quick Scan (-T4 -F)', args: '-T4 -F' },
      { id: 's2', type: 'match_msf', label: 'Auto-Match Metasploit Modules' },
    ],
  },
  {
    id: 'deep-audit',
    name: 'Deep Service & Vuln Audit',
    description: 'Service/version detection, default NSE scripts, vuln scripts, and MSF lookup.',
    steps: [
      { id: 's1', type: 'nmap', label: 'Service Version + Scripts (-sC -sV)', args: '-sC -sV' },
      { id: 's2', type: 'nmap', label: 'Vulnerability Scripts (--script vuln)', args: '--script vuln' },
      { id: 's3', type: 'match_msf', label: 'Auto-Match Metasploit Modules' },
    ],
  },
  {
    id: 'stealth-enum',
    name: 'Stealth Enumeration',
    description: 'SYN scan with version detection and MSF module suggestions.',
    steps: [
      { id: 's1', type: 'nmap', label: 'Stealth SYN Scan (-sS -sV)', args: '-sS -sV' },
      { id: 's2', type: 'match_msf', label: 'Auto-Match Metasploit Modules' },
    ],
  },
];

function extractServices(nmapOutput) {
  const services = [];
  const lines = (nmapOutput || '').split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*(\d+)\/(\w+)\s+(\w+)\s+(\S+)(?:\s+(.*))?$/);
    if (m && m[3].toLowerCase() === 'open') {
      services.push({
        port: m[1],
        protocol: m[2],
        service: m[4],
        version: (m[5] || '').trim(),
      });
    }
  }
  return services;
}

export default function Playbooks() {
  const navigate = useNavigate();
  const logRef = useRef(null);

  const [targets, setTargets] = useState([]);
  const [target, setTarget] = useState('');
  const [selectedId, setSelectedId] = useState(DEFAULT_PLAYBOOKS[0].id);
  const [running, setRunning] = useState(false);
  const [stepStates, setStepStates] = useState({});
  const [consoleLog, setConsoleLog] = useState('');
  const [matchedModules, setMatchedModules] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/targets')
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        setTargets(list);
        if (list.length > 0 && !target) setTarget(list[0].host);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [consoleLog]);

  const playbook = DEFAULT_PLAYBOOKS.find((p) => p.id === selectedId) || DEFAULT_PLAYBOOKS[0];

  const appendLog = (text) => setConsoleLog((prev) => prev + text + '\n');

  const runPlaybook = async () => {
    const host = target.trim();
    if (!host) {
      setError('Please select or enter a target host.');
      return;
    }

    setError('');
    setRunning(true);
    setConsoleLog('');
    setMatchedModules([]);
    const initial = {};
    playbook.steps.forEach((s) => { initial[s.id] = 'pending'; });
    setStepStates(initial);

    appendLog(`[*] Starting playbook: "${playbook.name}" on target ${host}`);
    let lastNmapOutput = '';

    try {
      for (const step of playbook.steps) {
        setStepStates((prev) => ({ ...prev, [step.id]: 'running' }));
        appendLog(`\n[>] Step: ${step.label}`);

        if (step.type === 'nmap') {
          const res = await api.post('/scan/run', { target: host, arguments: step.args });
          const out = res.data?.stdout || '';
          const err = res.data?.stderr || '';
          lastNmapOutput += '\n' + out;
          if (out) appendLog(out.trim());
          if (err) appendLog(`[stderr] ${err.trim()}`);
          setStepStates((prev) => ({ ...prev, [step.id]: 'done' }));
        } else if (step.type === 'match_msf') {
          const svcs = extractServices(lastNmapOutput);
          if (svcs.length === 0) {
            appendLog('[!] No open services detected to match against Metasploit.');
            setStepStates((prev) => ({ ...prev, [step.id]: 'done' }));
            continue;
          }
          const uniqueNames = [...new Set(svcs.map((s) => s.service).filter(Boolean))].slice(0, 5);
          appendLog(`[*] Searching Metasploit modules for: ${uniqueNames.join(', ')}`);
          const found = [];
          for (const svcName of uniqueNames) {
            try {
              const res = await api.get(`/msf/modules/search?q=${encodeURIComponent(svcName)}`);
              const mods = (res.data?.results || []).slice(0, 5);
              mods.forEach((m) => {
                if (!found.some((f) => f.type === m.type && f.name === m.name)) {
                  found.push({ ...m, matchedService: svcName });
                }
              });
            } catch {
              appendLog(`[-] MSF search failed for "${svcName}" (is MSF RPC connected?)`);
            }
          }
          setMatchedModules(found);
          appendLog(`[+] Matched ${found.length} Metasploit module(s).`);
          setStepStates((prev) => ({ ...prev, [step.id]: 'done' }));
        }
      }
      appendLog(`\n[+] Playbook "${playbook.name}" completed.`);
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      setError(msg);
      appendLog(`\n[-] Playbook aborted: ${msg}`);
    } finally {
      setRunning(false);
    }
  };

  const badgeCls = (status) => {
    if (status === 'done') return 'bg-green-100 text-green-700 border-green-300';
    if (status === 'running') return 'bg-amber-100 text-amber-700 border-amber-300 animate-pulse';
    if (status === 'error') return 'bg-red-100 text-red-700 border-red-300';
    return 'bg-gray-100 text-gray-500 border-gray-300';
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Automated Playbooks</h1>
          <p className="text-xs text-gray-500">
            Chain reconnaissance scans and Metasploit module discovery in one click.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
          {error}
        </div>
      )}

      {/* Playbook cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {DEFAULT_PLAYBOOKS.map((pb) => (
          <button
            key={pb.id}
            type="button"
            onClick={() => setSelectedId(pb.id)}
            className={`text-left p-4 rounded-lg border transition ${
              selectedId === pb.id
                ? 'bg-gray-900 text-white border-red-500 shadow'
                : 'bg-white text-gray-900 border-gray-200 hover:border-gray-400'
            }`}
          >
            <div className="font-bold text-sm mb-1">{pb.name}</div>
            <p className={`text-xs mb-3 ${selectedId === pb.id ? 'text-gray-300' : 'text-gray-500'}`}>
              {pb.description}
            </p>
            <div className="text-[10px] font-mono uppercase tracking-wider opacity-75">
              {pb.steps.length} steps
            </div>
          </button>
        ))}
      </div>

      {/* Run bar */}
      <div className="bg-white p-4 rounded-lg border border-gray-200 flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="block text-xs font-medium text-gray-600 mb-1">Target Host</label>
          <input
            list="playbook-targets"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder="e.g. 192.168.1.50"
            className="w-full border border-gray-300 rounded px-3 py-2 text-sm font-mono"
          />
          <datalist id="playbook-targets">
            {targets.map((t) => (
              <option key={t.id} value={t.host} />
            ))}
          </datalist>
        </div>
        <button
          type="button"
          onClick={runPlaybook}
          disabled={running}
          className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded text-sm font-semibold disabled:opacity-50"
        >
          {running ? 'Running Playbook...' : 'Run Playbook'}
        </button>
      </div>

      {/* Step pipeline */}
      <div className="bg-white p-4 rounded-lg border border-gray-200">
        <h2 className="text-sm font-bold text-gray-800 mb-3">Pipeline Steps — {playbook.name}</h2>
        <div className="space-y-2">
          {playbook.steps.map((step, i) => (
            <div key={step.id} className="flex items-center justify-between p-2.5 rounded border bg-gray-50">
              <div className="flex items-center gap-3">
                <span className="w-6 h-6 rounded-full bg-gray-900 text-white text-xs font-bold flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <div className="text-sm font-medium text-gray-900">{step.label}</div>
                  <div className="text-[11px] font-mono text-gray-500">
                    {step.type === 'nmap' ? `nmap ${step.args}` : 'msf.search_modules()'}
                  </div>
                </div>
              </div>
              <span className={`px-2 py-0.5 text-[11px] font-mono uppercase rounded border ${badgeCls(stepStates[step.id])}`}>
                {stepStates[step.id] || 'pending'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Execution log */}
      {(consoleLog || running) && (
        <div className="bg-[#0a0d12] rounded-lg border border-gray-800 overflow-hidden shadow">
          <div className="bg-gray-900 px-4 py-2 border-b border-gray-800 flex items-center justify-between">
            <span className="text-xs font-mono text-gray-300">Playbook Execution Log</span>
            <button
              type="button"
              onClick={() => setConsoleLog('')}
              className="px-2 py-0.5 text-[11px] font-mono bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded"
            >
              Clear
            </button>
          </div>
          <pre
            ref={logRef}
            className="p-4 max-h-72 overflow-y-auto font-mono text-xs leading-relaxed text-emerald-400 whitespace-pre-wrap"
          >
            {consoleLog}
          </pre>
        </div>
      )}

      {/* Matched MSF modules */}
      {matchedModules.length > 0 && (
        <div className="bg-white p-4 rounded-lg border border-gray-200">
          <h2 className="text-sm font-bold text-gray-800 mb-3">
            Matched Metasploit Modules ({matchedModules.length})
          </h2>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {matchedModules.map((m, idx) => (
              <div key={idx} className="flex items-center justify-between p-2 rounded border bg-gray-50 text-xs">
                <div className="min-w-0">
                  <span className="px-1.5 py-0.5 mr-2 rounded bg-blue-100 text-blue-700 font-mono text-[10px] uppercase">
                    {m.type}
                  </span>
                  <span className="font-mono font-semibold text-gray-900">{m.name}</span>
                  <span className="ml-2 text-gray-500">({m.matchedService})</span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/msf/modules')}
                  className="text-blue-600 hover:underline font-medium flex-shrink-0 ml-3"
                >
                  Open Modules
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
