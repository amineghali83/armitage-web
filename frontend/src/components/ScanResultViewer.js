import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../services/api';

export default function ScanResultViewer() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [scan, setScan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [parsedPorts, setParsedPorts] = useState([]);
  const [showModules, setShowModules] = useState(null); // { port, service, modules: [] }
const [showModuleDetails, setShowModuleDetails] = useState(null); // { type, name, details: {}, loading: true }
  const [moduleFilters, setModuleFilters] = useState({
    service: '',
    port: '',
    protocol: '',
  });

  useEffect(() => {
    api.get('/scan/results').then((r) => {
      const scans = r.data.scans || [];
      const s = scans.find((x) => String(x.id) === String(id));
      if (s) {
        setScan(s);
        setParsedPorts(parseNmapOutput(s.result));
      }
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [id]);

  const parseNmapOutput = (output) => {
    if (!output) return [];
    const ports = [];
    const lines = output.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const match = line.match(/^(\d+)\/(\w+)\s+(\w+)\s+(.*)$/);
      if (match) {
        ports.push({
          port: match[1],
          protocol: match[2],
          state: match[3],
          service: match[4] || '',
        });
      }
    }
    return ports;
  };

  const goBack = () => navigate(-1);

  const extractServiceTokens = (rawService) => {
    const cleaned = (rawService || '')
      .replace(/[()[\],;:/\\]+/g, ' ')
      .trim()
      .toLowerCase();
    const stopWords = new Set(['ubuntu', 'debian', 'linux', 'windows', 'httpd', 'protocol', 'server', 'service', 'unknown', 'tcpwrapped', 'netbios-ssn', 'ssl']);
    const tokens = cleaned
      .split(/\s+/)
      .filter((t) => t.length >= 2 && !/^\d[\d.p-]*$/.test(t) && !stopWords.has(t));
    const service = tokens[0] || '';
    const product = tokens[1] || '';
    return { service, product, all: tokens };
  };

  const fetchServiceModules = async (port, serviceName) => {
    const { service, product, all } = extractServiceTokens(serviceName);
    setShowModules({ port, service: serviceName, modules: [], loading: true, error: null });
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);
      const queries = Array.from(new Set([product, service].filter(Boolean)));
      if (queries.length === 0) queries.push(serviceName.trim().toLowerCase());

      const responses = await Promise.all(
        queries.map((q) =>
          api
            .get('/msf/modules/search', { params: { q }, signal: controller.signal })
            .then((r) => r.data.results || [])
            .catch(() => [])
        )
      );
      clearTimeout(timeoutId);

      // Deduplicate and score matches for precision
      const seen = new Set();
      const scored = [];
      for (const list of responses) {
        for (const m of list) {
          const mtype = (m.type || '').toLowerCase();
          const mname = (m.name || '').toLowerCase();
          const key = `${mtype}:${mname}`;
          if (!mname || seen.has(key)) continue;
          seen.add(key);

          let score = 0;
          if (product && mname.includes(product)) score += 10;
          if (service && mname.includes(service)) score += 5;
          for (const tok of all.slice(2)) {
            if (mname.includes(tok)) score += 2;
          }
          if (mtype.startsWith('exploit')) score += 3;
          else if (mtype === 'auxiliary') score += 1;

          scored.push({ ...m, type: mtype, _score: score });
        }
      }

      scored.sort((a, b) => b._score - a._score);
      setShowModules((prev) => ({
        ...prev,
        modules: scored,
        loading: false,
      }));
    } catch (e) {
      setShowModules((prev) => ({
        ...prev,
        modules: [],
        loading: false,
        error: e.name === 'AbortError'
          ? 'Request timed out. The Metasploit RPC may be slow or unreachable.'
          : e.message,
      }));
    }
  };

  const closeModules = () => setShowModules(null);

  const fetchModuleDetails = async (moduleType, moduleName) => {
    setShowModuleDetails({ type: moduleType, name: moduleName, details: {}, loading: true });
    try {
      const res = await api.get(`/msf/modules/${encodeURIComponent(moduleType)}/${encodeURIComponent(moduleName)}/details`);
      setShowModuleDetails(prev => ({
        ...prev,
        details: res.data || {},
        loading: false,
      }));
    } catch (e) {
      setShowModuleDetails(prev => ({
        ...prev,
        details: {},
        loading: false,
        error: e.message,
      }));
    }
  };

  const closeModuleDetails = () => setShowModuleDetails(null);

  if (loading) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        <p className="mt-4 text-gray-600">Loading scan result...</p>
      </div>
    );
  }

  if (!scan) {
    return (
      <div className="p-6">
        <button onClick={goBack} className="text-blue-600 hover:underline mb-4 inline-block">
          ← Back to Scan History
        </button>
        <div className="bg-red-50 border border-red-200 p-4 rounded">
          <h2 className="text-lg font-bold text-red-800">Scan not found</h2>
          <p className="text-red-600">The requested scan result does not exist.</p>
        </div>
      </div>
    );
  }

  const isSSH = scan.scan_type === 'nmap-ssh' || (scan.details || '').includes('ssh');
  const statusColor = scan.status === 'completed' ? 'text-green-600 bg-green-50' : 'text-yellow-600 bg-yellow-50';

  return (
    <div className="p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="mb-8 flex flex-col md:flex-row md:items-center justify-between border-b border-gray-200 pb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-800 mb-2">Scan Result Details</h1>
          <p className="text-gray-600">Scan ID: #{scan.id}</p>
        </div>
        <div className="flex gap-3 mt-4 md:mt-0">
          <button onClick={goBack} className="px-4 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 text-sm font-medium transition">
            Back to History
          </button>
          <button
            onClick={() => {
              const content = `Scan Result #${scan.id}\nTarget: ${scan.target}\nType: ${scan.scan_type}\nStatus: ${scan.status}\nStarted: ${scan.started_at}\n\nResult:\n${scan.result}`;
              navigator.clipboard.writeText(content).then(() => alert('Copied to clipboard!'));
            }}
            className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-sm font-medium transition"
          >
            Copy Result
          </button>
        </div>
      </div>

      {/* Scan Info Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
        <div className="bg-white p-5 rounded shadow border border-gray-100">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Target</div>
          <div className="text-lg font-mono text-gray-800">{scan.target}</div>
        </div>
        <div className="bg-white p-5 rounded shadow border border-gray-100">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Scan Type</div>
          <div className="text-lg font-medium text-blue-600">{scan.scan_type.toUpperCase()}</div>
        </div>
        <div className={`bg-white p-5 rounded shadow border border-gray-100 ${statusColor}`}>
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Status</div>
          <div className="text-lg font-medium">{scan.status}</div>
        </div>
        <div className="bg-white p-5 rounded shadow border border-gray-100">
          <div className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1">Started At</div>
          <div className="text-lg font-mono text-gray-800">{scan.started_at}</div>
        </div>
      </div>

      {/* Ports Table */}
      {parsedPorts.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
            <svg className="w-6 h-6 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
            Open Ports ({parsedPorts.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="min-w-full bg-white border border-gray-200 rounded shadow">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Port</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Protocol</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">State</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Service / Version</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {parsedPorts.map((p, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? 'bg-gray-50' : 'bg-white'}>
                    <td className="px-6 py-3 text-sm font-mono text-gray-800">{p.port}</td>
                    <td className="px-6 py-3 text-sm text-gray-600">{p.protocol}</td>
                    <td className="px-6 py-3 text-sm font-medium">
                      <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                        p.state.toLowerCase() === 'open' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'
                      }`}>
                        {p.state}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-sm text-gray-700">
                      <div className="flex items-center gap-2">
                        <span>{p.service}</span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            fetchServiceModules(p.port, p.service);
                          }}
                          className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded hover:bg-blue-200 transition"
                        >
                          Service Checker
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Service Checker Module List */}
{showModules && (
  <div className="mb-8 bg-white rounded shadow border border-gray-100">
    <div className="p-4 border-b border-gray-100 flex items-center justify-between">
      <div>
        <h2 className="text-lg font-bold text-gray-800 mb-1">
          Service Checker: {showModules.service} (Port {showModules.port})
        </h2>
        <p className="text-sm text-gray-500">
          Metasploit scanner modules related to <strong>{showModules.service}</strong>
        </p>
      </div>
      <button onClick={closeModules} className="text-gray-500 hover:text-red-500 text-sm font-medium">
        Close
      </button>
    </div>
    <div className="p-4">
      {showModules.loading && (
        <div className="flex items-center gap-2 p-4">
          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
          <span className="text-sm text-gray-600">Loading scanner modules...</span>
        </div>
      )}
      {showModules.error && (
        <div className="bg-red-50 border border-red-200 p-4 rounded text-red-700 text-sm">
          Error loading modules: {showModules.error}
        </div>
      )}
      {!showModules.loading && !showModules.error && (
        <>
          {/* Filter Controls */}
          <div className="mb-4 p-3 bg-gray-50 rounded border border-gray-100">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Filter by service name (e.g. ftp, http)"
                value={moduleFilters.service}
                onChange={(e) => setModuleFilters({ ...moduleFilters, service: e.target.value.toLowerCase() })}
                className="px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <input
                type="text"
                placeholder="Filter by port"
                value={moduleFilters.port}
                onChange={(e) => setModuleFilters({ ...moduleFilters, port: e.target.value })}
                className="px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              />
              <select
                value={moduleFilters.protocol}
                onChange={(e) => setModuleFilters({ ...moduleFilters, protocol: e.target.value })}
                className="px-3 py-2 border border-gray-300 rounded text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
              >
                <option value="">Protocol</option>
                <option value="tcp">TCP</option>
                <option value="udp">UDP</option>
              </select>
              <button
                onClick={() => setModuleFilters({ service: '', port: '', protocol: '' })}
                className="px-3 py-2 bg-gray-200 text-gray-700 rounded hover:bg-gray-300 text-sm transition"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Filtered modules count */}
          {moduleFilters.service || moduleFilters.port || moduleFilters.protocol && (
            <p className="text-sm text-gray-500 mb-2">
              Showing filtered results for {showModules.service}
            </p>
          )}

          {showModules.modules.length === 0 ? (
            <div className="bg-gray-50 p-4 rounded text-center text-gray-500 text-sm">
              No Metasploit scanner modules found for "{showModules.service}"
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full bg-white border border-gray-200 rounded">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Module Type</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Module Name</th>
                    <th className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {showModules.modules
        .filter((m) => {
          const moduleName = m.name.toLowerCase();

          // Service filter: split by spaces, match if module name contains at least 2 words
          if (moduleFilters.service) {
            const words = moduleFilters.service.split(/\s+/).filter(Boolean);
            const matchedWords = words.filter((w) => moduleName.includes(w));
            // Require at least 2 word matches (or all if only 1 word provided)
            const minMatch = words.length <= 1 ? words.length : 2;
            if (matchedWords.length < minMatch) return false;
          }

          if (moduleFilters.port && !moduleName.includes(moduleFilters.port)) return false;
          if (moduleFilters.protocol && !moduleName.includes(moduleFilters.protocol)) return false;
          return true;
        })
        .map((m, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? 'bg-gray-50' : 'bg-white'}>
                      <td className="px-6 py-3 text-sm text-gray-600">{m.type}</td>
                      <td className="px-6 py-3 text-sm font-mono text-gray-800">{m.name}</td>
                      <td className="px-6 py-3 text-sm">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            fetchModuleDetails(m.type || 'auxiliary', m.name);
                          }}
                          className="text-xs bg-blue-100 text-blue-700 px-2 py-1 rounded hover:bg-blue-200 transition"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  </div>
)}

{/* Module Details Popup */}
{showModuleDetails && (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50">
    <div className="bg-white rounded-lg shadow-2xl max-w-2xl w-full mx-4 max-h-[90vh] flex flex-col">
      <div className="p-4 border-b border-gray-200 flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-800">
          Module Details: {showModuleDetails.type}/{showModuleDetails.name}
        </h2>
        <button
          onClick={closeModuleDetails}
          className="text-gray-500 hover:text-red-500 text-xl font-bold"
        >
          ✕
        </button>
      </div>
      <div className="overflow-y-auto p-6">
        {showModuleDetails.loading && (
          <div className="flex items-center gap-2 p-4">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
            <span className="text-sm text-gray-600">Loading details...</span>
          </div>
        )}
        {showModuleDetails.error && (
          <div className="bg-red-50 border border-red-200 p-4 rounded text-red-700 text-sm">
            Error loading details: {showModuleDetails.error}
          </div>
        )}
        {!showModuleDetails.loading && !showModuleDetails.error && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div>
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Type</p>
                <p className="text-gray-900">{showModuleDetails.details.type || showModuleDetails.type}</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Rank</p>
                <p className="text-gray-900">{showModuleDetails.details.rank || 'normal'}</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Disclosure Date</p>
                <p className="text-gray-900">{showModuleDetails.details.disclosure_date || '—'}</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider">Full Name</p>
                <p className="text-gray-900 break-all">{showModuleDetails.details.fullname || showModuleDetails.name}</p>
              </div>
            </div>

            {showModuleDetails.details.description && (
              <div className="mb-6">
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">Description</p>
                <p className="text-gray-700 whitespace-pre-line">{showModuleDetails.details.description}</p>
              </div>
            )}

            {showModuleDetails.details.license && (
              <div className="mb-6">
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">License</p>
                <p className="text-gray-700">{showModuleDetails.details.license}</p>
              </div>
            )}

            {showModuleDetails.details.references && showModuleDetails.details.references.length > 0 && (
              <div className="mb-6">
                <p className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-2">References</p>
                <ul className="list-disc pl-5 space-y-1 text-gray-700">
                  {showModuleDetails.details.references.map((ref, i) => (
                    <li key={i}>{ref}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="mt-8 flex gap-3">
              <button
                onClick={() => {
                  setShowModuleDetails(null);
                  navigate('/msf/exploits', {
                    state: {
                      module: { type: showModuleDetails.type, name: showModuleDetails.name, ...showModuleDetails.details },
                      target: scan.target && scan.target !== 'unknown' ? scan.target : '',
                    },
                  });
                }}
                className="px-6 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
              >
                Use Module
              </button>
              <button
                onClick={closeModuleDetails}
                className="px-6 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 transition"
              >
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  </div>
)}

{/* Raw Output */}
      <div className="mb-8">
        <h2 className="text-xl font-bold text-gray-800 mb-4 flex items-center gap-2">
          <svg className="w-6 h-6 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Raw Nmap Output
        </h2>
        <div className="bg-gray-900 text-green-400 p-4 rounded overflow-x-auto font-mono text-sm leading-relaxed max-h-96 overflow-y-auto">
          <pre>{scan.result}</pre>
        </div>
      </div>

      {/* Scan Metadata */}
      <div className="bg-white p-5 rounded shadow border border-gray-100">
        <h2 className="text-lg font-bold text-gray-800 mb-4">Scan Metadata</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-500 text-sm">Scan ID</span>
            <span className="text-sm font-mono">{scan.id}</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-500 text-sm">Target Host</span>
            <span className="text-sm font-medium">{scan.target}</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-500 text-sm">Scan Type</span>
            <span className="text-sm font-medium">{scan.scan_type}</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-500 text-sm">Status</span>
            <span className={`text-sm font-medium ${statusColor.split(' ')[1]}`}>{scan.status}</span>
          </div>
          <div className="flex justify-between border-b border-gray-100 py-2">
            <span className="text-gray-500 text-sm">Started At</span>
            <span className="text-sm font-mono">{scan.started_at}</span>
          </div>
          {isSSH && (
            <div className="flex justify-between border-b border-gray-100 py-2">
              <span className="text-gray-500 text-sm">Execution Method</span>
              <span className="text-sm font-medium text-blue-600">SSH (Remote via Kali)</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
