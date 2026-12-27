import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';

function getSubnet(host) {
  if (!host || !host.includes('.')) return 'local';
  const parts = host.split('.');
  if (parts.length !== 4) return 'other';
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

function getOsLabel(osInfo) {
  const s = (osInfo || '').toLowerCase();
  if (s.includes('win')) return 'WIN';
  if (s.includes('linux') || s.includes('ubuntu') || s.includes('debian') || s.includes('kali')) return 'LNX';
  if (s.includes('mac') || s.includes('darwin') || s.includes('bsd')) return 'OSX';
  return 'HOST';
}

export default function NetworkTopology() {
  const navigate = useNavigate();
  const svgRef = useRef(null);

  const [targets, setTargets] = useState([]);
  const [sessions, setSessions] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);
  const [positions, setPositions] = useState({});
  const [dragging, setDragging] = useState(null);
  const [showAttackPaths, setShowAttackPaths] = useState(true);
  const [pivotSource, setPivotSource] = useState(null);
  const [pivotLinks, setPivotLinks] = useState(() => {
    try {
      const raw = localStorage.getItem('topology_pivot_links');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('topology_pivot_links', JSON.stringify(pivotLinks));
    } catch {}
  }, [pivotLinks]);

  const addPivotLink = (fromHost, toHost) => {
    if (!fromHost || !toHost || fromHost === toHost) return;
    setPivotLinks((prev) => {
      if (prev.some((l) => l.from === fromHost && l.to === toHost)) return prev;
      return [...prev, { from: fromHost, to: toHost }];
    });
  };

  const removePivotLinksFor = (host) => {
    setPivotLinks((prev) => prev.filter((l) => l.from !== host && l.to !== host));
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [tRes, sRes] = await Promise.all([
        api.get('/targets'),
        api.get('/msf/sessions').catch(() => ({ data: { sessions: {} } })),
      ]);
      const list = Array.isArray(tRes.data) ? tRes.data : [];
      setTargets(list);
      setSessions(sRes.data?.sessions || {});
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to load topology data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(() => {
      api.get('/msf/sessions')
        .then((res) => setSessions(res.data?.sessions || {}))
        .catch(() => {});
    }, 5000);
    return () => clearInterval(interval);
  }, []);

  const sessionHosts = useMemo(() => {
    const map = {};
    Object.entries(sessions || {}).forEach(([sid, info]) => {
      const host = info?.session_host || info?.target_host || info?.tunnel_peer?.split(':')[0];
      if (host) {
        if (!map[host]) map[host] = [];
        map[host].push({ id: sid, ...info });
      }
    });
    return map;
  }, [sessions]);

  const allTargets = useMemo(() => {
    const existingHosts = new Set(targets.map((t) => t.host));
    const sessionOnly = Object.entries(sessionHosts)
      .filter(([host]) => !existingHosts.has(host))
      .map(([host, sessList]) => ({
        id: `session-${host}`,
        host,
        status: 'compromised',
        os_info: sessList[0]?.platform || '',
        tags: 'active-session',
        services: [],
        virtual: true,
      }));
    return [...targets, ...sessionOnly];
  }, [targets, sessionHosts]);

  const filteredTargets = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return allTargets;
    return allTargets.filter(
      (t) =>
        (t.host || '').toLowerCase().includes(q) ||
        (t.os_info || '').toLowerCase().includes(q) ||
        (t.tags || '').toLowerCase().includes(q) ||
        (t.status || '').toLowerCase().includes(q)
    );
  }, [allTargets, filter]);

  const layout = useMemo(() => {
    const width = 920;
    const height = 560;
    const cx = width / 2;
    const cy = height / 2;

    const subnets = {};
    filteredTargets.forEach((t) => {
      const sn = getSubnet(t.host);
      if (!subnets[sn]) subnets[sn] = [];
      subnets[sn].push(t);
    });

    const subnetKeys = Object.keys(subnets);
    const nodes = {};
    const subnetCenters = {};

    subnetKeys.forEach((sn, si) => {
      const angle = (2 * Math.PI * si) / Math.max(subnetKeys.length, 1) - Math.PI / 2;
      const dist = subnetKeys.length === 1 ? 0 : 190;
      const scx = cx + dist * Math.cos(angle);
      const scy = cy + dist * Math.sin(angle);
      subnetCenters[sn] = { x: scx, y: scy };

      const group = subnets[sn];
      group.forEach((t, ti) => {
        const key = String(t.id);
        if (positions[key]) {
          nodes[key] = positions[key];
          return;
        }
        const hostAngle = (2 * Math.PI * ti) / Math.max(group.length, 1) - Math.PI / 2;
        const r = group.length === 1 ? (subnetKeys.length === 1 ? 120 : 65) : Math.min(130, 55 + group.length * 16);
        nodes[key] = {
          x: scx + r * Math.cos(hostAngle),
          y: scy + r * Math.sin(hostAngle),
        };
      });
    });

    return { width, height, cx, cy, nodes, subnets, subnetCenters };
  }, [filteredTargets, positions]);

  const handleMouseMove = (e) => {
    if (!dragging || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const scaleX = layout.width / rect.width;
    const scaleY = layout.height / rect.height;
    const x = Math.max(50, Math.min(layout.width - 50, (e.clientX - rect.left) * scaleX));
    const y = Math.max(50, Math.min(layout.height - 50, (e.clientY - rect.top) * scaleY));
    setPositions((prev) => ({ ...prev, [dragging]: { x, y } }));
  };

  const handleMouseUp = () => setDragging(null);

  const handleNodeContextMenu = (e, target) => {
    e.preventDefault();
    setSelected(target);
    setContextMenu({ x: e.clientX, y: e.clientY, target });
  };

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, []);

  return (
    <div className="p-6 h-full flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Network Topology</h1>
          <p className="text-xs text-gray-500">
            Interactive asset map grouped by subnet. Drag nodes to rearrange or right-click for actions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter host, OS, tag..."
            className="border border-gray-300 rounded px-3 py-1.5 text-sm bg-white"
          />
          <button
            onClick={() => setShowAttackPaths((v) => !v)}
            className={`border px-3 py-1.5 rounded text-sm ${
              showAttackPaths
                ? 'border-red-500 bg-red-50 text-red-700 font-medium'
                : 'border-gray-300 bg-white hover:bg-gray-50 text-gray-700'
            }`}
          >
            {showAttackPaths ? 'Attack Paths: ON' : 'Attack Paths: OFF'}
          </button>
          <button
            onClick={() => setPositions({})}
            className="border border-gray-300 bg-white hover:bg-gray-50 px-3 py-1.5 rounded text-sm"
          >
            Reset Layout
          </button>
          <button
            onClick={loadData}
            className="bg-gray-900 text-white hover:bg-gray-800 px-3 py-1.5 rounded text-sm"
          >
            Refresh
          </button>
        </div>
      </div>

      {pivotSource && (
        <div className="bg-amber-50 border border-amber-300 text-amber-800 text-xs px-4 py-2 rounded flex items-center justify-between">
          <span>
            Pivot mode active: click a destination host to draw an attack path from{' '}
            <strong className="font-mono">{pivotSource}</strong>.
          </span>
          <button
            onClick={() => setPivotSource(null)}
            className="underline font-medium hover:text-amber-900"
          >
            Cancel
          </button>
        </div>
      )}

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2 rounded">
          {error}
        </div>
      )}

      <div className="flex-1 flex gap-4 min-h-[520px]">
        <div className="flex-1 bg-gray-950 rounded-lg border border-gray-800 relative overflow-hidden">
          {loading ? (
            <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-sm">
              Loading topology...
            </div>
          ) : filteredTargets.length === 0 ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-400 text-sm gap-2">
              <p>No hosts to display.</p>
              <button
                onClick={() => navigate('/targets')}
                className="text-red-400 hover:underline text-xs"
              >
                Add targets in Target Dashboard
              </button>
            </div>
          ) : (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="w-full h-full select-none"
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            >
              {/* Grid pattern & arrow markers */}
              <defs>
                <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
                  <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1f2937" strokeWidth="0.5" />
                </pattern>
                <marker
                  id="attack-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#f97316" />
                </marker>
                <marker
                  id="session-arrow"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#ef4444" />
                </marker>
              </defs>
              <rect width="100%" height="100%" fill="url(#grid)" />

              {/* Attack path & pivot overlays */}
              {showAttackPaths && (
                <g>
                  {/* GW -> compromised hosts (active session paths) */}
                  {filteredTargets
                    .filter((t) => sessionHosts[t.host]?.length > 0)
                    .map((t) => {
                      const pos = layout.nodes[String(t.id)];
                      if (!pos) return null;
                      return (
                        <line
                          key={`atk-gw-${t.id}`}
                          x1={layout.cx}
                          y1={layout.cy}
                          x2={pos.x}
                          y2={pos.y}
                          stroke="#ef4444"
                          strokeWidth="2"
                          strokeDasharray="6 4"
                          markerEnd="url(#session-arrow)"
                          opacity="0.85"
                        />
                      );
                    })}

                  {/* User-defined pivot routes between hosts */}
                  {pivotLinks.map((link, idx) => {
                    const fromTarget = filteredTargets.find((t) => t.host === link.from);
                    const toTarget = filteredTargets.find((t) => t.host === link.to);
                    if (!fromTarget || !toTarget) return null;
                    const p1 = layout.nodes[String(fromTarget.id)];
                    const p2 = layout.nodes[String(toTarget.id)];
                    if (!p1 || !p2) return null;
                    return (
                      <line
                        key={`pivot-${idx}-${link.from}-${link.to}`}
                        x1={p1.x}
                        y1={p1.y}
                        x2={p2.x}
                        y2={p2.y}
                        stroke="#f97316"
                        strokeWidth="2.5"
                        strokeDasharray="5 3"
                        markerEnd="url(#attack-arrow)"
                      />
                    );
                  })}
                </g>
              )}

              {/* Edges: central node to subnet hubs and hosts */}
              {Object.entries(layout.subnets).map(([sn, group]) => {
                const center = layout.subnetCenters[sn];
                return (
                  <g key={`subnet-${sn}`}>
                    {Object.keys(layout.subnets).length > 1 && (
                      <line
                        x1={layout.cx}
                        y1={layout.cy}
                        x2={center.x}
                        y2={center.y}
                        stroke="#374151"
                        strokeWidth="1.5"
                        strokeDasharray="4 4"
                      />
                    )}
                    {group.map((t) => {
                      const pos = layout.nodes[String(t.id)];
                      if (!pos) return null;
                      const active = !!sessionHosts[t.host];
                      return (
                        <line
                          key={`edge-${t.id}`}
                          x1={center.x}
                          y1={center.y}
                          x2={pos.x}
                          y2={pos.y}
                          stroke={active ? '#ef4444' : '#4b5563'}
                          strokeWidth={active ? '2' : '1.2'}
                        />
                      );
                    })}
                    <text
                      x={center.x}
                      y={center.y - 12}
                      textAnchor="middle"
                      fill="#9ca3af"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {sn}
                    </text>
                  </g>
                );
              })}

              {/* Central gateway node */}
              <g>
                <circle cx={layout.cx} cy={layout.cy} r="20" fill="#111827" stroke="#6b7280" strokeWidth="2" />
                <text
                  x={layout.cx}
                  y={layout.cy + 4}
                  textAnchor="middle"
                  fill="#e5e7eb"
                  fontSize="9"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  GW
                </text>
              </g>

              {/* Host nodes */}
              {filteredTargets.map((t) => {
                const pos = layout.nodes[String(t.id)];
                if (!pos) return null;
                const isSelected = selected?.id === t.id;
                const activeSessions = sessionHosts[t.host] || [];
                const hasSession = activeSessions.length > 0;
                const isScanned = (t.status || '').toLowerCase() === 'scanned';
                const ringColor = hasSession ? '#ef4444' : isScanned ? '#22c55e' : '#6b7280';

                return (
                  <g
                    key={t.id}
                    transform={`translate(${pos.x}, ${pos.y})`}
                    className="cursor-pointer"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (pivotSource) {
                        addPivotLink(pivotSource, t.host);
                        setPivotSource(null);
                        setSelected(t);
                        return;
                      }
                      setDragging(String(t.id));
                      setSelected(t);
                    }}
                    onContextMenu={(e) => handleNodeContextMenu(e, t)}
                  >
                    {hasSession && (
                      <circle r="30" fill="none" stroke="#ef4444" strokeWidth="1.5" opacity="0.5" />
                    )}
                    <circle
                      r="24"
                      fill={isSelected ? '#1f2937' : '#111827'}
                      stroke={isSelected ? '#facc15' : ringColor}
                      strokeWidth={isSelected ? '3' : '2'}
                    />
                    <text
                      y="3"
                      textAnchor="middle"
                      fill="#f9fafb"
                      fontSize="10"
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      {getOsLabel(t.os_info)}
                    </text>
                    <text
                      y="38"
                      textAnchor="middle"
                      fill="#d1d5db"
                      fontSize="11"
                      fontFamily="monospace"
                    >
                      {t.host}
                    </text>
                    {t.services?.length > 0 && (
                      <text
                        y="50"
                        textAnchor="middle"
                        fill="#9ca3af"
                        fontSize="9"
                        fontFamily="monospace"
                      >
                        {t.services.length} svc
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          )}

          {/* Legend */}
          <div className="absolute bottom-3 left-3 bg-gray-900/90 border border-gray-800 rounded px-3 py-1.5 flex items-center gap-4 text-[11px] text-gray-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-green-500 inline-block" /> Scanned
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" /> Active Session
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-gray-500 inline-block" /> Unknown
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-4 border-t-2 border-dashed border-orange-500 inline-block" /> Pivot / Attack Path
            </span>
          </div>
        </div>

        {/* Inspector panel */}
        <div className="w-72 bg-white rounded-lg border border-gray-200 p-4 flex flex-col gap-3 overflow-auto">
          <h2 className="font-semibold text-sm text-gray-900 border-b pb-2">Host Inspector</h2>
          {!selected ? (
            <p className="text-xs text-gray-500">Select a host node on the map to inspect details.</p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-gray-400 uppercase text-[10px]">Host</div>
                <div className="font-mono font-bold text-sm text-gray-900">{selected.host}</div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="text-gray-400 uppercase text-[10px]">Status</div>
                  <div className="font-medium capitalize">{selected.status || 'unknown'}</div>
                </div>
                <div>
                  <div className="text-gray-400 uppercase text-[10px]">Port</div>
                  <div className="font-mono">{selected.port || 22}</div>
                </div>
              </div>
              {selected.os_info && (
                <div>
                  <div className="text-gray-400 uppercase text-[10px]">OS</div>
                  <div>{selected.os_info}</div>
                </div>
              )}
              {selected.tags && (
                <div>
                  <div className="text-gray-400 uppercase text-[10px]">Tags</div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {selected.tags.split(',').map((tag) => (
                      <span key={tag} className="bg-gray-100 border px-1.5 py-0.5 rounded text-[10px]">
                        {tag.trim()}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="text-gray-400 uppercase text-[10px] mb-1">
                  Discovered Services ({selected.services?.length || 0})
                </div>
                {!selected.services?.length ? (
                  <p className="text-gray-400 italic">No services scanned yet.</p>
                ) : (
                  <ul className="space-y-1 max-h-40 overflow-auto">
                    {selected.services.map((svc, idx) => (
                      <li key={idx} className="bg-gray-50 border rounded px-2 py-1 font-mono text-[10px]">
                        <span className="font-bold">{svc.port}/{svc.protocol}</span>{' '}
                        <span className="text-green-700">{svc.state}</span>{' '}
                        <span>{svc.service_name}</span>
                        {svc.version && <div className="text-gray-500">{svc.version}</div>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="pt-2 border-t flex flex-col gap-1.5">
                {sessionHosts[selected.host]?.length > 0 && (
                  <button
                    onClick={() => navigate(`/msf/session/${sessionHosts[selected.host][0].id}/console`)}
                    className="bg-red-600 text-white py-1.5 rounded text-xs hover:bg-red-700"
                  >
                    Open Session Console (#{sessionHosts[selected.host][0].id})
                  </button>
                )}
                <button
                  onClick={() => navigate('/scan', { state: { target: selected.host } })}
                  className="bg-gray-900 text-white py-1.5 rounded text-xs hover:bg-gray-800"
                >
                  Open Scanner
                </button>
                <button
                  onClick={() => navigate(`/terminal/${selected.host}`)}
                  className="border border-gray-300 py-1.5 rounded text-xs hover:bg-gray-50"
                >
                  Open SSH Terminal
                </button>
                <button
                  onClick={() => navigate('/targets')}
                  className="border border-gray-300 py-1.5 rounded text-xs hover:bg-gray-50"
                >
                  Manage Targets
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right-click context menu */}
      {contextMenu && (
        <div
          style={{ top: contextMenu.y, left: contextMenu.x }}
          className="fixed z-50 bg-gray-900 text-gray-100 border border-gray-700 rounded shadow-lg py-1 text-xs min-w-[160px]"
        >
          <div className="px-3 py-1 text-[10px] text-gray-400 font-mono border-b border-gray-800">
            {contextMenu.target.host}
          </div>
          {sessionHosts[contextMenu.target.host]?.length > 0 && (
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-gray-800 text-red-400 font-semibold"
              onClick={() =>
                navigate(`/msf/session/${sessionHosts[contextMenu.target.host][0].id}/console`)
              }
            >
              Open Session Console (#{sessionHosts[contextMenu.target.host][0].id})
            </button>
          )}
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-800 text-orange-400"
            onClick={() => setPivotSource(contextMenu.target.host)}
          >
            Pivot From Here...
          </button>
          {pivotLinks.some((l) => l.from === contextMenu.target.host || l.to === contextMenu.target.host) && (
            <button
              className="w-full text-left px-3 py-1.5 hover:bg-gray-800 text-gray-300"
              onClick={() => removePivotLinksFor(contextMenu.target.host)}
            >
              Clear Pivot Links
            </button>
          )}
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-800"
            onClick={() => navigate('/scan', { state: { target: contextMenu.target.host } })}
          >
            Scan Host
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-800"
            onClick={() => navigate(`/terminal/${contextMenu.target.host}`)}
          >
            SSH Terminal
          </button>
          <button
            className="w-full text-left px-3 py-1.5 hover:bg-gray-800"
            onClick={() => navigate('/targets')}
          >
            View in Targets
          </button>
        </div>
      )}
    </div>
  );
}
