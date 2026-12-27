import React, { createContext, useContext, useState, useEffect } from 'react';

const WorkspaceContext = createContext(null);

const STORAGE_LIST_KEY = 'armitage_workspaces';
const STORAGE_ACTIVE_KEY = 'armitage_active_workspace';

export function WorkspaceProvider({ children }) {
  const [workspaces, setWorkspaces] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_LIST_KEY) || '["Default"]');
      return Array.isArray(saved) && saved.length > 0 ? saved : ['Default'];
    } catch {
      return ['Default'];
    }
  });

  const [workspace, setWorkspaceState] = useState(() => {
    return localStorage.getItem(STORAGE_ACTIVE_KEY) || 'Default';
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LIST_KEY, JSON.stringify(workspaces));
    } catch {}
  }, [workspaces]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_KEY, workspace);
    } catch {}
  }, [workspace]);

  const setWorkspace = (name) => {
    if (name && workspaces.includes(name)) {
      setWorkspaceState(name);
    }
  };

  const createWorkspace = (name) => {
    const clean = (name || '').trim();
    if (!clean) return false;
    if (!workspaces.includes(clean)) {
      setWorkspaces((prev) => [...prev, clean]);
    }
    setWorkspaceState(clean);
    return true;
  };

  const deleteWorkspace = (name) => {
    if (name === 'Default' || workspaces.length <= 1) return false;
    const next = workspaces.filter((w) => w !== name);
    setWorkspaces(next);
    if (workspace === name) setWorkspaceState(next[0] || 'Default');
    return true;
  };

  return (
    <WorkspaceContext.Provider
      value={{ workspace, workspaces, setWorkspace, createWorkspace, deleteWorkspace }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  return useContext(WorkspaceContext);
}
