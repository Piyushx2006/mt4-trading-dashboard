const STORAGE_BACKEND_KEY = 'mt4_remote_backend_url';
const STORAGE_ACCESS_KEY = 'mt4_dashboard_access_key';

function parseHashParams(): { backend?: string; key?: string } {
  if (typeof window === 'undefined') return {};
  const raw = window.location.hash.replace(/^#/, '');
  if (!raw) return {};
  const params = new URLSearchParams(raw);
  const backend = params.get('backend') || undefined;
  const key = params.get('key') || undefined;
  if (backend) {
    sessionStorage.setItem(STORAGE_BACKEND_KEY, backend.replace(/\/+$/, ''));
  }
  if (key) {
    sessionStorage.setItem(STORAGE_ACCESS_KEY, key);
  }
  if (backend || key) {
    // Strip sensitive fragment params from address bar after capturing into sessionStorage
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  return { backend, key };
}

parseHashParams();

export function getBackendBaseUrl(): string {
  const fromSession = sessionStorage.getItem(STORAGE_BACKEND_KEY);
  if (fromSession) return fromSession.replace(/\/+$/, '');
  const fromEnv = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return fromEnv.replace(/\/+$/, '');
}

export function getDashboardAccessKey(): string {
  return sessionStorage.getItem(STORAGE_ACCESS_KEY) || '';
}

export function setRemoteConnection(backendUrl: string, accessKey: string): void {
  const cleaned = backendUrl.trim().replace(/\/+$/, '');
  if (cleaned) {
    sessionStorage.setItem(STORAGE_BACKEND_KEY, cleaned);
  } else {
    sessionStorage.removeItem(STORAGE_BACKEND_KEY);
  }
  if (accessKey.trim()) {
    sessionStorage.setItem(STORAGE_ACCESS_KEY, accessKey.trim());
  } else {
    sessionStorage.removeItem(STORAGE_ACCESS_KEY);
  }
}

export function clearRemoteConnection(): void {
  sessionStorage.removeItem(STORAGE_BACKEND_KEY);
  sessionStorage.removeItem(STORAGE_ACCESS_KEY);
}

export function isRemoteHosted(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host !== '127.0.0.1' && host !== 'localhost';
}

export function apiUrl(path: string): string {
  const base = getBackendBaseUrl();
  if (!base) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  const key = getDashboardAccessKey();
  if (key) {
    headers.set('X-Dashboard-Key', key);
  }
  return fetch(apiUrl(path), { ...init, headers });
}

export function buildWsUrl(path: string): string {
  const base = getBackendBaseUrl();
  const key = getDashboardAccessKey();
  const qs = key ? `?token=${encodeURIComponent(key)}` : '';

  if (base) {
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${path}${qs}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}${qs}`;
}
