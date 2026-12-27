import React, { useState, useEffect, useCallback, useRef } from 'react';
import api, {
  fetchJobs,
  fetchJobOutput,
  stopJob,
} from '../services/api';

function JobExplorer() {
  const [jobs, setJobs] = useState([]);
  const [jobOutputs, setJobOutputs] = useState({});
  const [loadingOutputs, setLoadingOutputs] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const recentJobsRef = useRef([]);

  const loadJobs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchJobs();
      const apiJobs = Array.isArray(res.data?.jobs) ? res.data.jobs : [];
      const apiIds = new Set(apiJobs.map((j) => String(j.job_id ?? j.id)));
      const merged = [
        ...apiJobs,
        ...recentJobsRef.current.filter((rj) => !apiIds.has(String(rj.job_id))),
      ];
      setJobs(merged);
      setError('');
    } catch (err) {
      setError(err.response?.data?.detail || err.message || 'Failed to load jobs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJobs();
    const interval = setInterval(loadJobs, 3000);
    return () => clearInterval(interval);
  }, [loadJobs]);

  useEffect(() => {
    window.registerNewJob = (jobId, moduleName, moduleType) => {
      const id = String(jobId);
      const newJob = {
        job_id: id,
        name: moduleName,
        type: moduleType,
        status: 'running',
        start_time: new Date().toISOString(),
      };
      recentJobsRef.current = [
        ...recentJobsRef.current.filter((j) => String(j.job_id) !== id),
        newJob,
      ];
      loadJobs();
    };
  }, [loadJobs]);

  const handleStop = async (jobId) => {
    try {
      await stopJob(jobId);
      loadJobs();
    } catch (err) {
      setError('Failed to stop job: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleDeleteJob = async (jobId) => {
    if (!window.confirm(`Remove job ${jobId} from history?`)) return;
    try {
      await api.delete(`/msf/jobs/${encodeURIComponent(jobId)}`);
      recentJobsRef.current = recentJobsRef.current.filter((j) => String(j.job_id) !== String(jobId));
      setJobs((prev) => prev.filter((j) => String(j.job_id ?? j.id ?? j.UUID ?? j.uuid) !== String(jobId)));
      setJobOutputs((prev) => {
        const next = { ...prev };
        delete next[jobId];
        return next;
      });
    } catch (err) {
      setError('Failed to delete job: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleClearAll = async () => {
    if (!window.confirm('Clear all job history?')) return;
    try {
      await api.delete('/msf/jobs');
      recentJobsRef.current = [];
      setJobs([]);
      setJobOutputs({});
    } catch (err) {
      setError('Failed to clear job history: ' + (err.response?.data?.detail || err.message));
    }
  };

  const handleLoadOutput = async (jobId) => {
    setLoadingOutputs((prev) => ({ ...prev, [jobId]: true }));
    try {
      const res = await fetchJobOutput(jobId);
      const output = res.data?.output;
      setJobOutputs((prev) => ({
        ...prev,
        [jobId]: output ? String(output) : 'No output/info available from Metasploit RPC (job may have finished).',
      }));
    } catch (err) {
      setJobOutputs((prev) => ({
        ...prev,
        [jobId]: 'Error loading output: ' + (err.response?.data?.detail || err.message),
      }));
    } finally {
      setLoadingOutputs((prev) => ({ ...prev, [jobId]: false }));
    }
  };

  const renderJobRow = (job) => {
    const jobId = String(job.job_id ?? job.id ?? job.UUID ?? job.uuid ?? '');
    const jobName = job.name || job.module || 'Unknown';
    const jobType = job.type || job.module_type || 'N/A';
    const jobStatus = job.status || job.state || 'running';
    const jobStart = job.start_time || job.created_at || 'N/A';
    return (
      <tr key={jobId} className="border-b">
        <td className="p-2">{jobId}</td>
        <td className="p-2">{jobType}</td>
        <td className="p-2 truncate max-w-xs">{jobName}</td>
        <td className="p-2">
          <span
            className={`px-2 py-1 rounded text-xs ${
              jobStatus === 'running'
                ? 'bg-yellow-100 text-yellow-800'
                : jobStatus === 'stopped'
                ? 'bg-red-100 text-red-800'
                : 'bg-green-100 text-green-800'
            }`}
          >
            {jobStatus}
          </span>
        </td>
        <td className="p-2 text-sm text-gray-600">{jobStart}</td>
        <td className="p-2">
          <button
            type="button"
            onClick={() => handleStop(jobId)}
            className="bg-red-500 text-white px-2 py-1 rounded text-xs hover:bg-red-600 disabled:opacity-50"
            disabled={jobStatus !== 'running'}
          >
            Stop
          </button>
          <button
            type="button"
            onClick={() => {
              const el = document.getElementById(`output-${jobId}`);
              if (el) el.scrollIntoView({ behavior: 'smooth' });
              handleLoadOutput(jobId);
            }}
            className="bg-blue-500 text-white px-2 py-1 rounded text-xs hover:bg-blue-600 ml-1"
          >
            Info / Output
          </button>
          <button
            type="button"
            onClick={() => handleDeleteJob(jobId)}
            className="text-red-600 hover:underline text-xs ml-2"
          >
            Delete
          </button>
        </td>
      </tr>
    );
  };

  return (
    <div className="p-6">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Job Explorer</h1>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleClearAll}
            className="bg-red-600 text-white px-4 py-2 rounded hover:bg-red-700 disabled:opacity-50"
            disabled={jobs.length === 0}
          >
            Clear All
          </button>
          <button
            type="button"
            onClick={loadJobs}
            className="bg-blue-600 text-white px-4 py-2 rounded hover:bg-blue-700 disabled:opacity-50"
            disabled={loading}
          >
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
          {error}
        </div>
      )}

      <table className="w-full border-collapse border mt-2">
        <thead>
          <tr className="bg-gray-100">
            <th className="p-2 border text-left">Job ID</th>
            <th className="p-2 border text-left">Type</th>
            <th className="p-2 border text-left">Module / Name</th>
            <th className="p-2 border text-left">Status</th>
            <th className="p-2 border text-left">Started</th>
            <th className="p-2 border text-left">Actions</th>
          </tr>
        </thead>
        <tbody>
          {jobs.length === 0 ? (
            <tr>
              <td colSpan="6" className="p-4 text-center text-gray-500">
                No active jobs found.
              </td>
            </tr>
          ) : (
            jobs.map(renderJobRow)
          )}
        </tbody>
      </table>

      {jobs.length > 0 && (
        <div className="mt-6">
          <h2 className="text-xl font-bold mb-2">Job Info / Output</h2>
          {jobs.map((job) => {
            const jobId = String(job.job_id ?? job.id ?? job.UUID ?? job.uuid ?? '');
            return (
              <div key={jobId} id={`output-${jobId}`} className="mb-4 border p-4 bg-gray-50 rounded">
                <div className="flex justify-between items-center mb-2">
                  <span className="font-semibold">Job {jobId}</span>
                  <button
                    type="button"
                    onClick={() => handleLoadOutput(jobId)}
                    disabled={loadingOutputs[jobId]}
                    className="bg-gray-600 text-white px-2 py-1 rounded text-xs hover:bg-gray-700 disabled:opacity-50"
                  >
                    {loadingOutputs[jobId] ? 'Loading...' : 'Load Info'}
                  </button>
                </div>
                <pre className="bg-black text-green-400 p-4 rounded overflow-x-auto text-xs font-mono whitespace-pre-wrap">
                  {jobOutputs[jobId] || 'Click "Load Info" to fetch details from Metasploit RPC...'}
                </pre>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default JobExplorer;
