// One small API client. The Android app can reuse the same pattern.
const BASE = import.meta.env.VITE_API_URL || '/api';
const KEY = 'elib_token';
export const coverUrl = (id) => `${BASE}/books/${id}/cover`; // real cover image (404 when none exists)

export function getToken() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}
export function setToken(token) {
  try {
    if (token) localStorage.setItem(KEY, token);
    else localStorage.removeItem(KEY);
  } catch { /* storage unavailable */ }
}

const DEVICE = 'zebook_device';
const HANDOFF = 'zebook_handoff';

function deviceKey() {
  try {
    let value = localStorage.getItem(DEVICE);
    if (!value) {
      value = crypto.randomUUID();
      localStorage.setItem(DEVICE, value);
    }
    return value;
  } catch {
    return '';
  }
}

export function stashHandoff() {
  const token = getToken();
  try { if (token) sessionStorage.setItem(HANDOFF, token); } catch { /* storage unavailable */ }
}

export function takeHandoff() {
  try {
    const token = sessionStorage.getItem(HANDOFF);
    sessionStorage.removeItem(HANDOFF);
    return token || undefined;
  } catch {
    return undefined;
  }
}

export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details; // field errors from the backend (Zod)
  }
}

export async function api(path, { method = 'GET', body, timeout } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  const device = deviceKey();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (device) headers['X-Device-Key'] = device;

  const controller = timeout ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller?.signal,
    });
  } catch {
    throw new ApiError(0, controller?.signal.aborted
      ? 'That took too long. Try again.'
      : 'Cannot reach the server. Check that the backend is running.');
  } finally {
    if (timer) clearTimeout(timer);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error || 'Something went wrong', data.details);
  return data;
}

export async function downloadTextFile(id, filename) {
  const headers = {};
  const token = getToken();
  const device = deviceKey();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (device) headers['X-Device-Key'] = device;
  const res = await fetch(`${BASE}/books/${id}/file`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, data.error || 'Could not download the file');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
