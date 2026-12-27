import { useState, useEffect } from 'react';
import api from '../services/api';
import { useWorkspace } from '../context/WorkspaceContext';

export default function ReportViewer() {
  const { workspace } = useWorkspace();
  const [targets, setTargets] = useState([]);
  const [scans, setScans] = useState([]);
  const [sessions, setSessions] = useState({});
  const [reports, setReports] = useState([]);
  const [format, setFormat] = useState('json');
  const [reportType, setReportType] = useState('full'); // 'executive' | 'technical' | 'full'
  const [loading, setLoading] = useState(true);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tRes, sRes, sessRes, rRes] = await Promise.all([
        api.get('/targets').catch(() => ({ data: [] })),
        api.get('/scan/results').catch(() => ({ data: { scans: [] } })),
        api.get('/msf/sessions').catch(() => ({ data: { sessions: {} } })),
        api.get('/reports').catch(() => ({ data: { reports: [] } })),
      ]);
      setTargets(Array.isArray(tRes.data) ? tRes.data : []);
      setScans(sRes.data?.scans || []);
      setSessions(sessRes.data?.sessions || {});
      setReports(rRes.data?.reports || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalServices = targets.reduce((acc, t) => acc + (t.services?.length || 0), 0);
  const scannedCount = targets.filter((t) => (t.status || '').toLowerCase() === 'scanned').length;
  const sessionEntries = Object.entries(sessions || {});
  const generatedAt = new Date().toLocaleString();

  const handleGenerate = async () => {
    try {
      const res = await api.post('/reports/generate', null, { params: { format } });
      setReports((prev) => [...prev, res.data]);
    } catch (err) {
      alert(err.response?.data?.detail || err.message);
    }
  };

  const handleExportHtml = () => {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Armitage Security Report - ${workspace}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111827; margin: 32px; line-height: 1.5; }
  h1 { margin-bottom: 4px; }
  .meta { color: #6b7280; font-size: 12px; margin-bottom: 24px; }
  .kpis { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; margin-bottom: 24px; }
  .kpi { border: 1px solid #e5e7eb; border-radius: 6px; padding: 12px; text-align: center; }
  .kpi .val { font-size: 24px; font-weight: bold; }
  .kpi .lbl { font-size: 11px; color: #6b7280; text-transform: uppercase; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 12px; }
  th, td { border: 1px solid #e5e7eb; padding: 8px; text-align: left; }
  th { background: #f3f4f6; }
  .mono { font-family: monospace; }
</style>
</head>
<body>
  <h1>Security Assessment Report</h1>
  <div class="meta">Workspace: <strong>${workspace}</strong> &middot; Mode: <strong>${reportType}</strong> &middot; Generated: ${generatedAt}</div>
  <div class="kpis">
    <div class="kpi"><div class="val">${targets.length}</div><div class="lbl">Targets</div></div>
    <div class="kpi"><div class="val">${scannedCount}</div><div class="lbl">Scanned</div></div>
    <div class="kpi"><div class="val">${totalServices}</div><div class="lbl">Services</div></div>
    <div class="kpi"><div class="val">${sessionEntries.length}</div><div class="lbl">Sessions</div></div>
    <div class="kpi"><div class="val">${scans.length}</div><div class="lbl">Scans</div></div>
  </div>
  ${reportType !== 'technical' ? `
  <h2>Executive Summary</h2>
  <p>During the assessment of workspace <strong>${workspace}</strong>, <strong>${targets.length}</strong> host(s) were tracked, <strong>${scannedCount}</strong> were scanned, <strong>${totalServices}</strong> open service(s) were identified, and <strong>${sessionEntries.length}</strong> active Metasploit session(s) were established.</p>
  ` : ''}
  ${reportType !== 'executive' ? `
  <h2>Targets &amp; Discovered Services</h2>
  <table>
    <thead><tr><th>Host</th><th>Status</th><th>OS</th><th>Services</th></tr></thead>
    <tbody>
      ${targets.map((t) => `<tr>
        <td class="mono">${t.host}</td>
        <td>${t.status || 'unknown'}</td>
        <td>${t.os_info || '-'}</td>
        <td class="mono">${(t.services || []).map((s) => `${s.port}/${s.protocol} ${s.service_name} ${s.version || ''}`).join('<br/>') || 'None'}</td>
      </tr>`).join('')}
    </tbody>
  </table>
  <h2>Active Sessions</h2>
  <table>
    <thead><tr><th>ID</th><th>Host</th><th>Type</th><th>Info</th></tr></thead>
    <tbody>
      ${sessionEntries.length === 0 ? '<tr><td colspan="4">No active sessions</td></tr>' : sessionEntries.map(([sid, info]) => `<tr>
        <td class="mono">#${sid}</td>
        <td class="mono">${info?.session_host || info?.target_host || '-'}</td>
        <td>${info?.type || '-'}</td>
        <td>${info?.info || '-'}</td>
      </tr>`).join('')}
    </tbody>
  </table>
  ` : ''}
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `armitage-report-${workspace.replace(/\s+/g, '-')}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
          <p className="text-xs text-gray-500">
            Executive &amp; Technical assessment reports for workspace <span className="font-mono font-semibold">{workspace}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={reportType}
            onChange={(e) => setReportType(e.target.value)}
            className="border border-gray-300 rounded px-3 py-1.5 text-sm bg-white"
          >
            <option value="full">Executive + Technical</option>
            <option value="executive">Executive Only</option>
            <option value="technical">Technical Only</option>
          </select>
          <button
            type="button"
            onClick={handleExportHtml}
            className="bg-gray-900 hover:bg-gray-800 text-white px-4 py-1.5 rounded text-sm font-medium"
          >
            Export HTML
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-red-600 hover:bg-red-700 text-white px-4 py-1.5 rounded text-sm font-medium"
          >
            Print / Save PDF
          </button>
        </div>
      </div>

      {/* Printable Report Preview */}
      <div className="bg-white border border-gray-200 rounded-lg p-6 space-y-6 shadow-sm">
        <div className="border-b pb-4">
          <h2 className="text-xl font-bold text-gray-900">Security Assessment Report</h2>
          <p className="text-xs text-gray-500 mt-1">
            Workspace: <strong className="font-mono">{workspace}</strong> &middot; View: <strong className="capitalize">{reportType}</strong> &middot; Generated: {generatedAt}
          </p>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Targets', val: targets.length, cls: 'text-gray-900' },
            { label: 'Scanned', val: scannedCount, cls: 'text-green-600' },
            { label: 'Services', val: totalServices, cls: 'text-blue-600' },
            { label: 'Active Sessions', val: sessionEntries.length, cls: 'text-red-600' },
            { label: 'Scans Run', val: scans.length, cls: 'text-indigo-600' },
          ].map((k) => (
            <div key={k.label} className="border rounded-lg p-3 text-center bg-gray-50">
              <div className={`text-2xl font-bold ${k.cls}`}>{loading ? '—' : k.val}</div>
              <div className="text-[11px] uppercase tracking-wider text-gray-500">{k.label}</div>
            </div>
          ))}
        </div>

        {reportType !== 'technical' && (
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-gray-700 mb-2">
              Executive Summary
            </h3>
            <p className="text-sm text-gray-700">
              During the assessment of workspace <strong>{workspace}</strong>, <strong>{targets.length}</strong> host(s)
              were tracked, <strong>{scannedCount}</strong> were scanned with Nmap, <strong>{totalServices}</strong> open
              service(s) were discovered, and <strong>{sessionEntries.length}</strong> active Metasploit session(s) are
              currently established.
            </p>
          </div>
        )}

        {reportType !== 'executive' && (
          <>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-gray-700 mb-2">
                Targets &amp; Discovered Services
              </h3>
              <div className="overflow-x-auto">
                <table className="min-w-full border text-xs">
                  <thead>
                    <tr className="bg-gray-100 border-b">
                      <th className="p-2 text-left">Host</th>
                      <th className="p-2 text-left">Status</th>
                      <th className="p-2 text-left">OS</th>
                      <th className="p-2 text-left">Services</th>
                    </tr>
                  </thead>
                  <tbody>
                    {targets.length === 0 ? (
                      <tr><td colSpan={4} className="p-3 text-center text-gray-500">No targets found.</td></tr>
                    ) : targets.map((t) => (
                      <tr key={t.id} className="border-b">
                        <td className="p-2 font-mono font-semibold">{t.host}</td>
                        <td className="p-2 capitalize">{t.status || 'unknown'}</td>
                        <td className="p-2">{t.os_info || '—'}</td>
                        <td className="p-2 font-mono">
                          {t.services?.length
                            ? t.services.map((s) => `${s.port}/${s.protocol} ${s.service_name}`).join(', ')
                            : 'None'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider text-gray-700 mb-2">
                Active Metasploit Sessions
              </h3>
              <table className="min-w-full border text-xs">
                <thead>
                  <tr className="bg-gray-100 border-b">
                    <th className="p-2 text-left">ID</th>
                    <th className="p-2 text-left">Host</th>
                    <th className="p-2 text-left">Type</th>
                    <th className="p-2 text-left">Info</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionEntries.length === 0 ? (
                    <tr><td colSpan={4} className="p-3 text-center text-gray-500">No active sessions.</td></tr>
                  ) : sessionEntries.map(([sid, info]) => (
                    <tr key={sid} className="border-b">
                      <td className="p-2 font-mono">#{sid}</td>
                      <td className="p-2 font-mono">{info?.session_host || info?.target_host || '—'}</td>
                      <td className="p-2 uppercase">{info?.type || '—'}</td>
                      <td className="p-2">{info?.info || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Legacy backend report generation */}
      <div className="p-4 bg-gray-50 border rounded print:hidden">
        <h2 className="text-sm font-bold mb-3 text-gray-700">Server-Side Report Archive</h2>
        <div className="flex gap-3 mb-4">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="border p-2 rounded text-sm bg-white"
          >
            <option value="json">JSON</option>
            <option value="pdf">PDF</option>
          </select>
          <button
            onClick={handleGenerate}
            className="bg-blue-600 text-white px-4 py-2 rounded text-sm"
          >
            Generate
          </button>
        </div>
        <table className="min-w-full border text-xs bg-white">
          <thead>
            <tr className="border-b bg-gray-100">
              <th className="p-2 text-left">Format</th>
              <th className="p-2 text-left">Status</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r, i) => (
              <tr key={i} className="border-b">
                <td className="p-2">{r.format}</td>
                <td className="p-2">{r.status}</td>
              </tr>
            ))}
            {reports.length === 0 && (
              <tr>
                <td className="p-3 text-center text-gray-500" colSpan={2}>
                  No archived reports yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
