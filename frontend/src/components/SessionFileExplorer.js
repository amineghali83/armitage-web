import { useState, useEffect, useCallback, useRef } from 'react';
import api from '../services/api';

function parseLsOutput(raw) {
  const entries = [];
  const lines = (raw || '').split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    // Skip Meterpreter header/separator lines
    if (
      trimmed.startsWith('Listing:') ||
      trimmed.startsWith('Mode') ||
      trimmed.startsWith('----') ||
      trimmed.startsWith('====') ||
      trimmed.startsWith('No entries')
    ) {
      continue;
    }

    // Meterpreter ls format: "100644/rw-r--r--  1234  fil  2024-01-01 12:00:00 +0000  filename"
    const m = trimmed.match(/^\d+\/\S+\s+(\d+)\s+(dir|fil|lnk)\s+\S+\s+\S+(?:\s+\S+)?\s+(.+)$/i);
    if (m) {
      entries.push({
        size: m[1],
        type: m[2].toLowerCase() === 'dir' ? 'dir' : 'file',
        name: m[3].trim(),
      });
      continue;
    }

    // Simple fallback for shell ls output
    const unixMatch = trimmed.match(/^([d\-l])[rwx\-]{9}\s+\d+\s+\S+\s+\S+\s+(\d+)\s+\S+\s+\d+\s+\S+\s+(.+)$/);
    if (unixMatch) {
      entries.push({
        size: unixMatch[2],
        type: unixMatch[1] === 'd' ? 'dir' : 'file',
        name: unixMatch[3].trim(),
      });
    }
  }
  return entries.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export default function SessionFileExplorer({ sessionId, onClose, onRunInConsole }) {
  const [cwd, setCwd] = useState('');
  const [pathInput, setPathInput] = useState('');
  const [entries, setEntries] = useState([]);
  const [rawListing, setRawListing] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null); // { name, content }
  const reqIdRef = useRef(0);

  const runSessionCmd = useCallback(async (cmd) => {
    const res = await api.post(
      `/msf/sessions/${sessionId}/command`,
      { command: cmd },
      { timeout: 10000 }
    );
    return res.data?.output || '';
  }, [sessionId]);

  const loadDirectory = useCallback(async (targetPath = '') => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    setError('');
    setPreview(null);
    try {
      if (targetPath) {
        await runSessionCmd(`cd "${targetPath}"`);
        if (reqId !== reqIdRef.current) return;
      }
      const pwdOut = await runSessionCmd('pwd');
      if (reqId !== reqIdRef.current) return;
      const current = pwdOut.split('\n').map((l) => l.trim()).filter(Boolean).pop() || targetPath || '.';
      setCwd(current);
      setPathInput(current);

      const lsOut = await runSessionCmd('ls');
      if (reqId !== reqIdRef.current) return;
      setRawListing(lsOut);
      setEntries(parseLsOutput(lsOut));
    } catch (err) {
      if (reqId !== reqIdRef.current) return;
      const msg = err.code === 'ECONNABORTED'
        ? 'Request timed out waiting for session response. Click Refresh to retry.'
        : (err.response?.data?.detail || err.message || 'Failed to read directory');
      setError(msg);
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [runSessionCmd]);

  useEffect(() => {
    loadDirectory();
    return () => { reqIdRef.current += 1; };
  }, [loadDirectory]);

  const handleOpenEntry = async (entry) => {
    if (entry.type === 'dir') {
      loadDirectory(entry.name);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const content = await runSessionCmd(`cat "${entry.name}"`);
      setPreview({ name: entry.name, content: content || '(empty file)' });
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleDownload = (entry) => {
    const sep = cwd.includes('\\') ? '\\' : '/';
    const fullPath = cwd.endsWith(sep) ? `${cwd}${entry.name}` : `${cwd}${sep}${entry.name}`;
    if (onRunInConsole) {
      onRunInConsole(`download "${fullPath}"`);
    }
  };

  const handleDelete = async (entry) => {
    if (!window.confirm(`Delete "${entry.name}" on target session #${sessionId}?`)) return;
    setLoading(true);
    setError('');
    try {
      await runSessionCmd(`rm "${entry.name}"`);
      await loadDirectory();
    } catch (err) {
      setError(err.response?.data?.detail || err.message);
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[85vh] bg-gray-900 border border-gray-700 rounded-xl shadow-2xl flex flex-col overflow-hidden text-gray-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gray-950 border-b border-gray-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 font-mono text-sm font-bold">
              File Explorer — Session #{sessionId}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2.5 py-1 bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded text-xs"
          >
            Close
          </button>
        </div>

        {/* Path Toolbar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadDirectory(pathInput.trim());
          }}
          className="px-4 py-2.5 bg-gray-900 border-b border-gray-800 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={() => loadDirectory('..')}
            disabled={loading}
            className="px-2.5 py-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded text-xs font-mono disabled:opacity-50"
          >
            ↑ Up
          </button>
          <input
            value={pathInput}
            onChange={(e) => setPathInput(e.target.value)}
            placeholder="Remote directory path..."
            className="flex-1 bg-gray-950 border border-gray-700 rounded px-3 py-1.5 text-xs font-mono text-gray-100 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-xs font-semibold disabled:opacity-50"
          >
            Go
          </button>
          <button
            type="button"
            onClick={() => loadDirectory()}
            disabled={loading}
            className="px-3 py-1.5 bg-gray-800 hover:bg-gray-700 border border-gray-700 rounded text-xs disabled:opacity-50"
          >
            Refresh
          </button>
        </form>

        {error && (
          <div className="mx-4 mt-3 px-3 py-2 bg-red-950/70 border border-red-800 text-red-300 rounded text-xs font-mono">
            {error}
          </div>
        )}

        {/* Listing Area */}
        <div className="flex-1 min-h-[260px] overflow-y-auto p-4">
          {loading ? (
            <div className="text-center py-12 text-gray-400 text-xs font-mono">
              Loading remote directory...
            </div>
          ) : entries.length > 0 ? (
            <table className="w-full text-xs font-mono">
              <thead>
                <tr className="text-gray-500 border-b border-gray-800 text-left">
                  <th className="py-2 px-2">Name</th>
                  <th className="py-2 px-2 w-24">Type</th>
                  <th className="py-2 px-2 w-28 text-right">Size</th>
                  <th className="py-2 px-2 w-40 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/60">
                {entries.map((entry) => (
                  <tr key={`${entry.type}-${entry.name}`} className="hover:bg-gray-800/50">
                    <td className="py-2 px-2">
                      <button
                        type="button"
                        onClick={() => handleOpenEntry(entry)}
                        className={`hover:underline text-left ${entry.type === 'dir' ? 'text-amber-300 font-semibold' : 'text-emerald-300'
                          }`}
                      >
                        {entry.type === 'dir' ? '📁 ' : '📄 '}
                        {entry.name}
                      </button>
                    </td>
                    <td className="py-2 px-2 text-gray-400 uppercase">{entry.type}</td>
                    <td className="py-2 px-2 text-right text-gray-400">{entry.size}</td>
                    <td className="py-2 px-2 text-right space-x-2">
                      {entry.type === 'file' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleDownload(entry)}
                            className="text-blue-400 hover:underline"
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(entry)}
                            className="text-red-400 hover:underline"
                          >
                            Delete
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <pre className="text-xs font-mono text-gray-300 whitespace-pre-wrap bg-gray-950 p-3 rounded border border-gray-800">
              {rawListing || '(empty directory)'}
            </pre>
          )}
        </div>

        {/* File Preview */}
        {preview && (
          <div className="border-t border-gray-800 bg-gray-950 p-3 max-h-52 flex flex-col">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-mono text-emerald-400 font-semibold">
                Preview: {preview.name}
              </span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="text-[11px] text-gray-400 hover:text-white"
              >
                Close Preview
              </button>
            </div>
            <pre className="flex-1 overflow-auto text-xs font-mono text-gray-200 whitespace-pre-wrap">
              {preview.content}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
