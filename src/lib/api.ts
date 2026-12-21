export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// --- tiny pub/sub so the UI can show "server is waking up" and "session expired" states
type Listener = (waking: boolean) => void;
let waking = false;
const wakingListeners = new Set<Listener>();

export function onWaking(fn: Listener): () => void {
  wakingListeners.add(fn);
  fn(waking);
  return () => {
    wakingListeners.delete(fn);
  };
}

function setWaking(value: boolean) {
  if (waking === value) return;
  waking = value;
  wakingListeners.forEach((fn) => fn(waking));
}

type AuthListener = () => void;
const authListeners = new Set<AuthListener>();

export function onUnauthorized(fn: AuthListener): () => void {
  authListeners.add(fn);
  return () => {
    authListeners.delete(fn);
  };
}

const RETRY_STATUSES = new Set([502, 503, 504]);
const RETRIES = 5;
const RETRY_DELAY_MS = 2500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      // A proxy or waking server can return 502/503/504 briefly: retry quietly.
      if (RETRY_STATUSES.has(res.status)) {
        throw new ApiError(res.status, 'The server is waking up. Please wait a moment.');
      }

      const text = await res.text();
      let data: unknown = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = null;
        }
      }

      if (!res.ok) {
        const message =
          (data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
            ? (data as { error: string }).error
            : null) || `Request failed (${res.status}). Please try again.`;
        if (res.status === 401 && path !== '/api/login') {
          authListeners.forEach((fn) => fn());
        }
        setWaking(false);
        throw new ApiError(res.status, message);
      }

      setWaking(false);
      return data as T;
    } catch (err) {
      lastError = err;
      const retryable = !(err instanceof ApiError) || RETRY_STATUSES.has(err.status);
      if (!retryable) throw err;
      if (err instanceof ApiError && err.status === 401) throw err;
      if (attempt < RETRIES) {
        setWaking(true);
        await sleep(RETRY_DELAY_MS);
      }
    }
  }

  setWaking(false);
  if (lastError instanceof ApiError) {
    throw new ApiError(lastError.status, lastError.message);
  }
  throw new ApiError(0, 'Cannot reach the shop server. Check your internet connection and try again.');
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  del: <T>(path: string) => request<T>('DELETE', path),
};

/** Download the full JSON backup using the current session. */
export async function downloadBackup(): Promise<void> {
  const res = await fetch('/api/backup', { credentials: 'same-origin' });
  if (!res.ok) {
    let message = `Backup failed (${res.status}).`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') message = data.error;
    } catch {
      // ignore
    }
    throw new ApiError(res.status, message);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dorji-mama-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
