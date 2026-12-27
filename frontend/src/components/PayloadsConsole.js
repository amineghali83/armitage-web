import { useState, useEffect } from 'react';
import api from '../services/api';
import { useNavigate, useLocation } from 'react-router-dom';

export default function PayloadsConsole() {
  const [navigate] = useNavigate();
  const location = useLocation();
  const sessionId = location?.state?.sessionId;
  const payloadType = location?.state?.type || 'meterpreter';

  const [payloads, setPayloads] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [output, setOutput] = useState('');
  const [history, setHistory] = useState('');

  useEffect(() => {
    if (!sessionId) {
      setOutput('❌ No session ID provided');
      return;
    }
    setLoading(true);
    api.get(`/msf/payloads?type=${payloadType}&session=${sessionId}`)
      .then(res => {
        setPayloads(res.data.payloads || []);
        setLoading(false);
      })
      .catch(err => {
        setOutput(`❌ Failed to load payloads: ${err.response?.data?.detail || err.message}`);
        setLoading(false);
      });
  }, [sessionId, payloadType]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setHistory('');
    setOutput(`🔧 Generating ${selected.name} payload...`);
    try {
      const res = await api.post('/msf/payloads/generate', {
        sessionId,
        payloadType: selected.type,
        options: selected.options || {}
      });
      setOutput(res.data.output || '✅ Payload generated successfully');
      setHistory(`Command: generate ${selected.name}\nOutput: ${res.data.output || ''}`);
      // Auto-connect to the new meterpreter session
      setTimeout(() => {
        navigate('/terminal/127.0.0.1', {
          state: {
            host: '127.0.0.1',
            sessionId: res.data.sessionId || sessionId,
            type: 'meterpreter'
          }
        });
      }, 2000);
    } catch (err) {
      setOutput(`❌ Payload generation failed: ${err.response?.data?.detail || err.message}`);
      setHistory(`[Error] ${err.response?.data?.detail || err.message}`);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-gray-800">
          {sessionId ? `Meterpreter Payloads (Session ${sessionId})` : 'Meterpreter Payloads'}
        </h1>
        <button
          type="button"
          onClick={() => navigate('/msf/sessions')}
          className="text-sm text-gray-600 hover:text-gray-900"
        >
          ← Back to Sessions
        </button>
      </div>

      {sessionId ? (
        <div>
          <h2 className="text-lg font-medium text-gray-700 mb-3">Select Payload</h2>
          {loading ? (
            <p className="text-gray-500">Loading payloads...</p>
          ) : payloads.length === 0 ? (
            <p className="text-gray-500">No payloads found for this session.</p>
          ) : (
            <div className="space-y-2">
              {payloads.map((p) => (
                <div
                  key={p.name}
                  className={`p-3 rounded border ${selected?.name === p.name ? 'bg-red-600 text-white' : 'bg-gray-800 text-white hover:bg-gray-700'}`}
                  onClick={() => setSelected(p)}
                >
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-gray-400">{p.description || ''}</div>
                  {selected?.name === p.name && (
                    <div className="text-green-400 text-sm font-medium">✓ Selected</div>
                  )}
                </div>
              ))}
            </div>
          )}
          {selected && (
            <div className="mt-4 p-4 bg-green-100 text-green-800 rounded border border-green-300">
              <strong>Selected:</strong> {selected.name}<br />
              <small>Type: {selected.type}</small>
            </div>
          )}
        </div>
      ) : null}

      {/* Generation Form */}
      {sessionId && !loading && (
        <div className="mt-6 p-4 bg-blue-100 text-blue-800 rounded border border-blue-300">
          <h3 className="font-medium mb-3">Generate Meterpreter Payload</h3>
          <form onSubmit={handleGenerate} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Payload Options (JSON)
              </label>
              <textarea
                value ="" // placeholder={JSON.stringify(selected?.options || {}, null, 2)}
                onChange={(e) => {
                  // Handle options if needed
                }}
                className="w-full p-2 rounded border bg-gray-900 text-white font-mono text-sm resize-none h-24"
                placeholder="e.g., { 'LHOST': '192.168.1.100', 'LPORT': '4444' }
              />
            </div>
            <button
              type="submit"
              disabled={!selected}
              className="w-full bg-green-600 text-white py-2 rounded hover:bg-green-700 disabled:opacity-50"
            >
              {selected ? `Generate ${selected.name}` : 'Select a payload first'}
            </button>
          </form>
        </div>
      )}

      {/* Output Console */}
      {output && (
        <div className="mt-6 p-4 bg-gray-800 text-green-400 rounded border border-gray-700">
          <h3 className="font-medium mb-2">Output</h3>
          <pre className="text-xs font-mono whitespace-pre-wrap">{output}</pre>
        </div>
      )}

      {/* Command History */}
      {history && (
        <div className="mt-4 p-3 bg-gray-800 text-sm rounded border border-gray-700">
          <h4 className="font-medium mb-2 text-gray-400">History</h4>
          <pre className="text-xs font-mono whitespace-pre-wrap">{history}</pre>
        </div>
      )}
    </div>
  );
}