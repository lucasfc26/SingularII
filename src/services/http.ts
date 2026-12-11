/* ------------------------------------------------------------------
   Transport layer. With VITE_DATA_MODE=api every service talks to the
   REST backend (server/); otherwise data lives in localStorage (demo).
------------------------------------------------------------------- */
export const API_BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api';
export const API_MODE = import.meta.env.VITE_DATA_MODE === 'api';

export class ApiError extends Error {
  /** `code` identifies special cases (EMAIL_NOT_VERIFIED, PASSWORD_RESET_REQUIRED…). */
  constructor(message: string, public status = 500, public code?: string, public data?: Record<string, unknown>) {
    super(message);
  }
}

export const delay = (min = 180, max = 520) =>
  API_MODE || import.meta.env.MODE === 'test' ? Promise.resolve() : new Promise<void>((r) => setTimeout(r, min + Math.random() * (max - min)));

const TOKEN_KEY = 'singularii:token';
export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (t: string | null) => {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* noop */
    }
  },
};

/** Fired after a successful write to the API (lists cached in memory are dropped). */
export const MUTATION_EVENT = 'singularii:mutated';

/** JSON request against the backend; throws ApiError with the server message. */
export async function request<T>(path: string, init: Omit<RequestInit, 'body'> & { body?: unknown } = {}): Promise<T> {
  const token = tokenStore.get();
  const { body, headers, ...rest } = init;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(headers ?? {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  // any successful write may change what lists return: drop the cached lists
  // (the view counter is the exception, it fires on every page view)
  const write = (rest.method ?? 'GET').toUpperCase() !== 'GET';
  if (write && res.ok && path !== '/views') window.dispatchEvent(new Event(MUTATION_EVENT));
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!res.ok) throw new ApiError((data && (data.error as string)) || res.statusText, res.status, data?.code, data);
  return data as T;
}
