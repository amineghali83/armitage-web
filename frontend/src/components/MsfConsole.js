import { useState } from 'react';
import api from '../services/api';

export default function MsfConsole() {
  const [command, setCommand] = useState('');
  const [history, setHistory] = useState('Connected to embedded MSF Console. Try "version", "sessions -l", or "search ftp".\n');
  const [prompt, setPrompt] = useState('msf6 > ');
  const [running, setRunning] = useState(false);

  const handleExec = async (e) => {
    e.preventDefault();
    const cmd = command.trim();
    if (!cmd) return;
    setCommand('');
    setRunning(true);
    setHistory((prev) => `${prev}\n${prompt}${cmd}\n`);
    try {
      const res = await api.post('/msf/console/exec', { command: cmd });
      setHistory((prev) => `${prev}${res.data.output || ''}`);
      if (res.data.prompt) setPrompt(res.data.prompt);
    } catch (err) {
      setHistory((prev) => `${prev}[Error] ${err.response?.data?.detail || err.message}\n`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-gray-800">MSF Console</h1>
        <button
          type="button"
          onClick={() => setHistory('')}
          className="text-sm text-gray-600 hover:text-gray-900"
        >
          Clear
        </button>
      </div>
      <pre className="bg-black text-green-400 p-4 rounded-t border border-gray-800 h-96 overflow-y-auto text-xs font-mono whitespace-pre-wrap">
        {history}
      </pre>
      <form onSubmit={handleExec} className="flex bg-gray-900 p-2 rounded-b border-x border-b border-gray-800 gap-2">
        <span className="text-green-400 font-mono text-sm self-center pl-2">{prompt}</span>
        <input
          value={command}
          onChange={(e) => setCommand(e.target.value)}
          placeholder="Enter msfconsole command..."
          className="flex-1 bg-transparent text-white font-mono text-sm outline-none"
          autoFocus
        />
        <button
          type="submit"
          disabled={running}
          className="px-4 py-1.5 bg-green-600 text-white rounded text-xs hover:bg-green-700 disabled:opacity-50"
        >
          {running ? '...' : 'Run'}
        </button>
      </form>
    </div>
  );
}
