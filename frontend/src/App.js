import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, NavLink, useNavigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspaceProvider, useWorkspace } from './context/WorkspaceContext';
import TargetDashboard from './components/TargetDashboard';
import Dashboard from './components/Dashboard';
import ScanRunner from './components/ScanRunner';
import ModuleBrowser from './components/ModuleBrowser';
import ExploitRunner from './components/ExploitRunner';
import SessionManager from './components/SessionManager';
import LiveTerminal from './components/LiveTerminal';
import ReportViewer from './components/ReportViewer';
import ScanResultViewer from './components/ScanResultViewer';
import Settings from './components/Settings';
import JobExplorer from './components/JobExplorer';
import MsfConsole from './components/MsfConsole';
import MeterpreterShellConsole from './components/MeterpreterShellConsole';
import NetworkTopology from './components/NetworkTopology';
import Playbooks from './components/Playbooks';
import LootVault from './components/LootVault';
import EngagementNotes from './components/EngagementNotes';
import AuditLogs from './components/AuditLogs';
import CommandPalette from './components/CommandPalette';
import ScheduledScans from './components/ScheduledScans';

function Login() {
  const { login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      if (!res.ok) throw new Error('Invalid credentials');
      const data = await res.json();
      login(data.access_token, username);
      navigate('/');
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="p-6 max-w-md mx-auto">
      <h1 className="text-2xl font-bold mb-4">Login</h1>
      {error && <p className="text-red-500">{error}</p>}
      <form onSubmit={handleLogin} className="space-y-2">
        <input className="border p-2 w-full" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input className="border p-2 w-full" type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className="bg-blue-600 text-white p-2 w-full">Login</button>
      </form>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Login />;
}

function WorkspaceSwitcher() {
  const { workspace, workspaces, setWorkspace, createWorkspace } = useWorkspace();
  const handleNew = () => {
    const name = window.prompt('New workspace / engagement name:');
    if (name && name.trim()) createWorkspace(name.trim());
  };
  return (
    <div className="flex items-center gap-1.5 mr-2">
      <span className="text-[10px] uppercase tracking-wider text-gray-500">Workspace:</span>
      <select
        value={workspace}
        onChange={(e) => setWorkspace(e.target.value)}
        className="bg-gray-900 border border-gray-700 text-gray-200 rounded px-2 py-0.5 text-xs font-mono"
      >
        {workspaces.map((w) => (
          <option key={w} value={w}>{w}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={handleNew}
        title="Create new workspace"
        className="px-1.5 py-0.5 bg-gray-800 hover:bg-gray-700 text-gray-300 border border-gray-700 rounded text-xs"
      >
        +
      </button>
    </div>
  );
}

function App() {
  const linkCls = ({ isActive }) =>
    `block px-3 py-2 rounded text-sm transition ${
      isActive ? 'bg-red-600 text-white font-semibold' : 'text-gray-300 hover:bg-gray-800 hover:text-white'
    }`;

  return (
    <AuthProvider>
      <WorkspaceProvider>
      <BrowserRouter>
        <CommandPalette />
        <div className="min-h-screen flex flex-col bg-gray-900">
          <header className="bg-gray-950 border-b border-gray-800 px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 inline-block" />
              <span className="text-white font-bold tracking-wide text-sm">ARMITAGE</span>
              <span className="text-xs text-gray-500 ml-1">Web C2 Workspace</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-gray-400">
              <WorkspaceSwitcher />
              <NavLink to="/msf/console" className="hover:text-green-400">MSF Console</NavLink>
              <NavLink to="/terminal/127.0.0.1" className="hover:text-green-400">SSH Terminal</NavLink>
              <NavLink to="/settings" className="hover:text-white">Settings</NavLink>
            </div>
          </header>

          <div className="flex flex-1 min-h-0">
            <aside className="w-48 bg-gray-950 border-r border-gray-800 p-3 flex-shrink-0 space-y-1">
              <NavLink to="/" end className={linkCls}>Dashboard</NavLink>
              <NavLink to="/targets" className={linkCls}>Targets</NavLink>
              <NavLink to="/topology" className={linkCls}>Topology</NavLink>
              <NavLink to="/scan" className={linkCls}>Scan</NavLink>
              <NavLink to="/scheduled-scans" className={linkCls}>Scheduled Scans</NavLink>
              <NavLink to="/playbooks" className={linkCls}>Playbooks</NavLink>
              <div className="pt-3 pb-1 px-3 text-[10px] uppercase tracking-wider text-gray-500">Metasploit</div>
              <NavLink to="/msf/modules" className={linkCls}>Modules</NavLink>
              <NavLink to="/msf/exploits" className={linkCls}>Exploit Runner</NavLink>
              <NavLink to="/msf/sessions" className={linkCls}>Sessions</NavLink>
              <NavLink to="/msf/jobs" className={linkCls}>Job Explorer</NavLink>
              <NavLink to="/msf/console" className={linkCls}>MSF Console</NavLink>
              <div className="pt-3 pb-1 px-3 text-[10px] uppercase tracking-wider text-gray-500">Operations</div>
              <NavLink to="/loot" className={linkCls}>Loot Vault</NavLink>
              <NavLink to="/notes" className={linkCls}>Notes &amp; Checklist</NavLink>
              <NavLink to="/audit" className={linkCls}>Audit Logs</NavLink>
              <NavLink to="/terminal/127.0.0.1" className={linkCls}>SSH Terminal</NavLink>
              <NavLink to="/reports" className={linkCls}>Reports</NavLink>
              <NavLink to="/settings" className={linkCls}>Settings</NavLink>
            </aside>

            <main className="flex-1 bg-gray-100 overflow-auto">
              <Routes>
                <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/targets" element={<ProtectedRoute><TargetDashboard /></ProtectedRoute>} />
                <Route path="/topology" element={<ProtectedRoute><NetworkTopology /></ProtectedRoute>} />
                <Route path="/scan" element={<ProtectedRoute><ScanRunner /></ProtectedRoute>} />
                <Route path="/scheduled-scans" element={<ProtectedRoute><ScheduledScans /></ProtectedRoute>} />
                <Route path="/playbooks" element={<ProtectedRoute><Playbooks /></ProtectedRoute>} />
                <Route path="/loot" element={<ProtectedRoute><LootVault /></ProtectedRoute>} />
                <Route path="/notes" element={<ProtectedRoute><EngagementNotes /></ProtectedRoute>} />
                <Route path="/audit" element={<ProtectedRoute><AuditLogs /></ProtectedRoute>} />
                <Route path="/msf/modules" element={<ProtectedRoute><ModuleBrowser /></ProtectedRoute>} />
                <Route path="/msf/modules/:type/:name/details" element={<ProtectedRoute><ModuleBrowser /></ProtectedRoute>} />
                <Route path="/msf/exploits" element={<ProtectedRoute><ExploitRunner /></ProtectedRoute>} />
                <Route path="/msf/sessions" element={<ProtectedRoute><SessionManager /></ProtectedRoute>} />
                <Route path="/msf/console" element={<ProtectedRoute><MsfConsole /></ProtectedRoute>} />
                <Route path="/terminal/:host" element={<ProtectedRoute><LiveTerminal /></ProtectedRoute>} />
                <Route path="/reports" element={<ProtectedRoute><ReportViewer /></ProtectedRoute>} />
                <Route path="/scan/result/:id" element={<ProtectedRoute><ScanResultViewer /></ProtectedRoute>} />
                <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
                <Route path="/msf/jobs" element={<ProtectedRoute><JobExplorer /></ProtectedRoute>} />
                <Route path="/msf/session/:id/console" element={<ProtectedRoute><MeterpreterShellConsole /></ProtectedRoute>} />
                <Route path="/login" element={<Login />} />
              </Routes>
            </main>
          </div>
        </div>
      </BrowserRouter>
      </WorkspaceProvider>
    </AuthProvider>
  );
}

export default App;
