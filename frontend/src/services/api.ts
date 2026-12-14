const API_BASE = import.meta.env.VITE_API_URL || '/api';

let onSessionInvalid: (() => void) | null = null;
export function registerSessionInvalidHandler(handler: () => void) {
  onSessionInvalid = handler;
}

function clearSessionAndNotify() {
  localStorage.removeItem('df_access_token');
  localStorage.removeItem('df_refresh_token');
  localStorage.removeItem('df_user');
  if (onSessionInvalid) {
    onSessionInvalid();
  }
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  code?: string;

  constructor(message: string, status: number, details?: unknown, code?: string) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('df_access_token');
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && typeof options.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && localStorage.getItem('df_refresh_token') && !path.includes('/auth/')) {
    // Attempt silent token refresh
    const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken: localStorage.getItem('df_refresh_token') }),
    });
    if (refreshRes.ok) {
      const tokens = (await refreshRes.json()) as { accessToken: string; refreshToken: string };
      localStorage.setItem('df_access_token', tokens.accessToken);
      localStorage.setItem('df_refresh_token', tokens.refreshToken);
      headers.set('Authorization', `Bearer ${tokens.accessToken}`);
      const retry = await fetch(`${API_BASE}${path}`, { ...options, headers });
      const retryData = await retry.json().catch(() => ({}));
      if (!retry.ok) {
        throw new ApiError(retryData.error || 'Yêu cầu thất bại', retry.status, retryData.details, retryData.code);
      }
      return retryData as T;
    } else {
      clearSessionAndNotify();
    }
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (data.code === 'ACCOUNT_LOCKED') {
      clearSessionAndNotify();
    }
    throw new ApiError(data.error || 'Đã xảy ra lỗi kết nối.', res.status, data.details, data.code);
  }
  return data as T;
}
