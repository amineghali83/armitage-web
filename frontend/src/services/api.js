import axios from 'axios';

const API_BASE = process.env.REACT_APP_API_URL || 'http://localhost:8000';

const api = axios.create({
  baseURL: API_BASE,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// Sessions
export const fetchSessions = () => api.get('/msf/sessions');

// Service Checker
export const fetchScannerModulesByService = (serviceName) =>
  api.get(`/msf/modules/search`, { params: { q: serviceName } });

// Jobs
export const fetchJobs = () => api.get('/msf/jobs');
export const fetchJobOutput = (jobId) => api.get(`/msf/jobs/${jobId}/output`);
export const stopJob = (jobId) => api.post(`/msf/jobs/${jobId}/stop`);

export default api;
