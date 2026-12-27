import React, { useState, useEffect } from 'react';

export default function Settings() {
  const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [testResult, setTestResult] = useState(null);
  const [sshTestResult, setSshTestResult] = useState(null);

  const [settings, setSettings] = useState({
    MSF_RPC_HOST: '127.0.0.1',
    MSF_RPC_PORT: '55553',
    MSF_RPC_USER: '',
    MSF_RPC_PASS: '',
    MSF_RPC_SSL: false,
    EXECUTION_MODE: 'local',
    SSH_HOST: '',
    SSH_USER: '',
    SSH_PASS: '',
    SSH_ENABLE_SCAN: false,
    DEFAULT_HANDLER_PAYLOAD: 'windows/meterpreter/reverse_tcp',
    DEFAULT_HANDLER_LHOST: '0.0.0.0',
    DEFAULT_HANDLER_LPORT: '4444',
  });

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    try {
      const res = await fetch(`${API_URL}/settings`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (!res.ok) throw new Error('Failed to load settings');
      const data = await res.json();
      setSettings({
        MSF_RPC_HOST: data.MSF_RPC_HOST || '127.0.0.1',
        MSF_RPC_PORT: String(data.MSF_RPC_PORT || '55553'),
        MSF_RPC_USER: data.MSF_RPC_USER || '',
        MSF_RPC_PASS: data.MSF_RPC_PASS || '',
        MSF_RPC_SSL: data.MSF_RPC_SSL || false,
        EXECUTION_MODE: data.EXECUTION_MODE || 'local',
        SSH_HOST: data.SSH_HOST || '',
        SSH_USER: data.SSH_USER || '',
        SSH_PASS: data.SSH_PASS || '',
        SSH_ENABLE_SCAN: data.SSH_ENABLE_SCAN || false,
        DEFAULT_HANDLER_PAYLOAD: data.DEFAULT_HANDLER_PAYLOAD || 'windows/meterpreter/reverse_tcp',
        DEFAULT_HANDLER_LHOST: data.DEFAULT_HANDLER_LHOST || '0.0.0.0',
        DEFAULT_HANDLER_LPORT: String(data.DEFAULT_HANDLER_LPORT || '4444'),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    setError('');
    try {
      const res = await fetch(`${API_URL}/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          MSF_RPC_HOST: settings.MSF_RPC_HOST,
          MSF_RPC_PORT: parseInt(settings.MSF_RPC_PORT) || 55553,
          MSF_RPC_USER: settings.MSF_RPC_USER,
          MSF_RPC_PASS: settings.MSF_RPC_PASS,
          MSF_RPC_SSL: settings.MSF_RPC_SSL,
          EXECUTION_MODE: settings.EXECUTION_MODE,
          SSH_HOST: settings.SSH_HOST,
          SSH_USER: settings.SSH_USER,
          SSH_PASS: settings.SSH_PASS,
          SSH_ENABLE_SCAN: settings.SSH_ENABLE_SCAN,
          DEFAULT_HANDLER_PAYLOAD: settings.DEFAULT_HANDLER_PAYLOAD,
          DEFAULT_HANDLER_LHOST: settings.DEFAULT_HANDLER_LHOST,
          DEFAULT_HANDLER_LPORT: parseInt(settings.DEFAULT_HANDLER_LPORT) || 4444,
        }),
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Failed to save settings');
      }
      const data = await res.json();
      setMessage(data.message || 'Settings saved successfully');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTest = async (e) => {
    if (e) e.preventDefault();
    setTesting(true);
    setTestResult(null);
    try {
      // Save current form settings first so .env and os.environ are up to date
      const saveRes = await fetch(`${API_URL}/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          MSF_RPC_HOST: settings.MSF_RPC_HOST,
          MSF_RPC_PORT: parseInt(settings.MSF_RPC_PORT) || 55553,
          MSF_RPC_USER: settings.MSF_RPC_USER,
          MSF_RPC_PASS: settings.MSF_RPC_PASS,
          MSF_RPC_SSL: settings.MSF_RPC_SSL,
          EXECUTION_MODE: settings.EXECUTION_MODE,
          SSH_HOST: settings.SSH_HOST,
          SSH_USER: settings.SSH_USER,
          SSH_PASS: settings.SSH_PASS,
          SSH_ENABLE_SCAN: settings.SSH_ENABLE_SCAN,
          DEFAULT_HANDLER_PAYLOAD: settings.DEFAULT_HANDLER_PAYLOAD,
          DEFAULT_HANDLER_LHOST: settings.DEFAULT_HANDLER_LHOST,
          DEFAULT_HANDLER_LPORT: parseInt(settings.DEFAULT_HANDLER_LPORT) || 4444,
        }),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json();
        throw new Error(errData.detail || 'Failed to save settings');
      }

      const res = await fetch(`${API_URL}/settings/test-msf`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });
      const data = await res.json();
      setTestResult(data);
    } catch (err) {
      setTestResult({ connected: false, error: err.message });
    } finally {
      setTesting(false);
    }
  };

  const handleTestSSH = async () => {
    setTesting(true);
    setSshTestResult(null);
    try {
      // First save the current settings so .env has the SSH values
      const saveRes = await fetch(`${API_URL}/settings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          MSF_RPC_HOST: settings.MSF_RPC_HOST,
          MSF_RPC_PORT: parseInt(settings.MSF_RPC_PORT) || 55553,
          MSF_RPC_USER: settings.MSF_RPC_USER,
          MSF_RPC_PASS: settings.MSF_RPC_PASS,
          MSF_RPC_SSL: settings.MSF_RPC_SSL,
          EXECUTION_MODE: settings.EXECUTION_MODE,
          SSH_HOST: settings.SSH_HOST,
          SSH_USER: settings.SSH_USER,
          SSH_PASS: settings.SSH_PASS,
          SSH_ENABLE_SCAN: settings.SSH_ENABLE_SCAN,
          DEFAULT_HANDLER_PAYLOAD: settings.DEFAULT_HANDLER_PAYLOAD,
          DEFAULT_HANDLER_LHOST: settings.DEFAULT_HANDLER_LHOST,
          DEFAULT_HANDLER_LPORT: parseInt(settings.DEFAULT_HANDLER_LPORT) || 4444,
        }),
      });
      if (!saveRes.ok) {
        const errData = await saveRes.json();
        throw new Error(errData.detail || 'Failed to save settings');
      }
      const saveData = await saveRes.json();

      // Then test the SSH connection
      const testRes = await fetch(`${API_URL}/settings/test-ssh`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${localStorage.getItem('token')}`,
        },
      });
      const testData = await testRes.json();
      setSshTestResult(testData);
    } catch (err) {
      setSshTestResult({ connected: false, error: err.message });
    } finally {
      setTesting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 text-center">
        <p className="text-gray-500">Loading settings...</p>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">Settings</h1>

      {message && (
        <div className="mb-4 p-3 bg-green-100 border border-green-400 text-green-700 rounded">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white p-6 rounded shadow border">
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            MSF RPC Host
          </label>
          <input
            type="text"
            className="border p-2 w-full rounded"
            value={settings.MSF_RPC_HOST}
            onChange={(e) => setSettings({ ...settings, MSF_RPC_HOST: e.target.value })}
            placeholder="127.0.0.1"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            MSF RPC Port
          </label>
          <input
            type="number"
            className="border p-2 w-full rounded"
            value={settings.MSF_RPC_PORT}
            onChange={(e) => setSettings({ ...settings, MSF_RPC_PORT: e.target.value })}
            placeholder="55553"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            MSF RPC Username
          </label>
          <input
            type="text"
            className="border p-2 w-full rounded"
            value={settings.MSF_RPC_USER}
            onChange={(e) => setSettings({ ...settings, MSF_RPC_USER: e.target.value })}
            placeholder="msf_user"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            MSF RPC Password
          </label>
          <input
            type="password"
            className="border p-2 w-full rounded"
            value={settings.MSF_RPC_PASS}
            onChange={(e) => setSettings({ ...settings, MSF_RPC_PASS: e.target.value })}
            placeholder="••••••"
          />
        </div>

        <div className="mb-6 flex items-start">
          <input
            type="checkbox"
            checked={settings.MSF_RPC_SSL}
            onChange={(e) =>
              setSettings({ ...settings, MSF_RPC_SSL: e.target.checked })
            }
            className="mt-1 h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
          />
          <label className="ml-2 text-sm text-gray-700">Enable SSL</label>
        </div>

        <h3 className="text-lg font-bold mt-8 mb-4">Execution Mode & SSH Settings</h3>
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Execution Mode
          </label>
          <select
            className="border p-2 w-full rounded bg-white"
            value={settings.EXECUTION_MODE}
            onChange={(e) => setSettings({ ...settings, EXECUTION_MODE: e.target.value })}
          >
            <option value="local">Local (Running inside Kali Linux)</option>
            <option value="ssh">Remote (Run tools via SSH on Kali VM)</option>
            <option value="auto">Auto-detect (Local on Linux, SSH elsewhere)</option>
          </select>
          <p className="text-xs text-gray-500 mt-1">
            Controls whether Nmap and system tools execute locally or remotely over SSH.
          </p>
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            SSH Host
          </label>
          <input
            type="text"
            className="border p-2 w-full rounded"
            value={settings.SSH_HOST}
            onChange={(e) => setSettings({ ...settings, SSH_HOST: e.target.value })}
            placeholder="192.168.1.253"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            SSH Username
          </label>
          <input
            type="text"
            className="border p-2 w-full rounded"
            value={settings.SSH_USER}
            onChange={(e) => setSettings({ ...settings, SSH_USER: e.target.value })}
            placeholder="msfuser"
          />
        </div>

        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            SSH Password
          </label>
          <input
            type="password"
            className="border p-2 w-full rounded"
            value={settings.SSH_PASS}
            onChange={(e) => setSettings({ ...settings, SSH_PASS: e.target.value })}
            placeholder="••••••"
          />
        </div>

        <div className="mb-6 flex items-start">
          <input
            type="checkbox"
            checked={settings.SSH_ENABLE_SCAN}
            onChange={(e) =>
              setSettings({ ...settings, SSH_ENABLE_SCAN: e.target.checked })
            }
            className="mt-1 h-4 w-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
          />
          <label className="ml-2 text-sm text-gray-700">Enable Scan via SSH</label>
        </div>

        <h3 className="text-lg font-bold mt-8 mb-4">Default Listener (multi/handler)</h3>
        <div className="mb-4">
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Default Payload Module
          </label>
          <select
            className="border p-2 w-full rounded font-mono text-sm bg-white"
            value={settings.DEFAULT_HANDLER_PAYLOAD}
            onChange={(e) => setSettings({ ...settings, DEFAULT_HANDLER_PAYLOAD: e.target.value })}
          >
            {[
              'windows/meterpreter/reverse_tcp',
              'windows/x64/meterpreter/reverse_tcp',
              'windows/meterpreter/reverse_https',
              'windows/x64/meterpreter/reverse_https',
              'windows/meterpreter/reverse_http',
              'windows/meterpreter_reverse_tcp',
              'windows/x64/meterpreter_reverse_tcp',
              'windows/meterpreter_reverse_https',
              'linux/x86/meterpreter/reverse_tcp',
              'linux/x64/meterpreter/reverse_tcp',
              'linux/x86/meterpreter_reverse_tcp',
              'linux/x64/meterpreter_reverse_tcp',
              'android/meterpreter/reverse_tcp',
              'android/meterpreter/reverse_https',
              'osx/x64/meterpreter/reverse_tcp',
              'python/meterpreter/reverse_tcp',
              'python/meterpreter/reverse_https',
              'php/meterpreter/reverse_tcp',
              'java/meterpreter/reverse_tcp',
            ].map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Listening Host (LHOST)
            </label>
            <input
              type="text"
              className="border p-2 w-full rounded font-mono text-sm"
              value={settings.DEFAULT_HANDLER_LHOST}
              onChange={(e) => setSettings({ ...settings, DEFAULT_HANDLER_LHOST: e.target.value })}
              placeholder="0.0.0.0"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Listening Port (LPORT)
            </label>
            <input
              type="number"
              className="border p-2 w-full rounded font-mono text-sm"
              value={settings.DEFAULT_HANDLER_LPORT}
              onChange={(e) => setSettings({ ...settings, DEFAULT_HANDLER_LPORT: e.target.value })}
              placeholder="4444"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="bg-blue-600 text-white px-6 py-2 rounded hover:bg-blue-700 disabled:opacity-50 mr-2"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>

        <button
          type="button"
          onClick={handleTest}
          disabled={testing}
          className="bg-gray-600 text-white px-6 py-2 rounded hover:bg-gray-700 disabled:opacity-50 mr-2"
        >
          {testing ? 'Testing...' : 'Test MSF Connection'}
        </button>

        <button
          type="button"
          onClick={handleTestSSH}
          disabled={testing}
          className="bg-indigo-600 text-white px-6 py-2 rounded hover:bg-indigo-700 disabled:opacity-50"
        >
          {testing ? 'Testing...' : 'Test SSH Connection'}
        </button>
      </form>

      {testResult && (
        <div className={`mt-6 p-4 rounded border ${testResult.connected ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          <h3 className="font-bold mb-2">
            {testResult.connected ? 'MSF Connection Test - Success' : 'MSF Connection Test - Failed'}
          </h3>
          {testResult.version && <p>Version: {testResult.version.version || testResult.version}</p>}
          {!testResult.connected && testResult.error && <p>Error: {testResult.error}</p>}
        </div>
      )}

      {sshTestResult && (
        <div className={`mt-4 p-4 rounded border ${sshTestResult.connected ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
          <h3 className="font-bold mb-2">
            {sshTestResult.connected ? 'SSH Connection Test - Success' : 'SSH Connection Test - Failed'}
          </h3>
          {sshTestResult.message && <p>{sshTestResult.message}</p>}
          {!sshTestResult.connected && sshTestResult.error && <p>Error: {sshTestResult.error}</p>}
        </div>
      )}
    </div>
  );
}
