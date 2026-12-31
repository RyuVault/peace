'use client';

// Klien HTTP tipis untuk API internal Peace. Semua request membawa cookie sesi.
export class ApiClientError extends Error {
  status: number; code: string; details?: unknown; retryAfter?: number;
  constructor(status: number, code: string, message: string, details?: unknown, retryAfter?: number) {
    super(message); this.name = 'ApiClientError'; this.status = status; this.code = code; this.details = details; this.retryAfter = retryAfter;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = path.startsWith('/api') || path.startsWith('/media') ? path : `/api${path}`;
  const headers: Record<string, string> = { Accept: 'application/json', ...(opts.headers ?? {}) };
  let body: BodyInit | undefined;
  if (opts.body instanceof FormData) body = opts.body;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET');
  let res: Response;
  try {
    res = await fetch(url, { method, body, headers, credentials: 'same-origin', signal: opts.signal, cache: 'no-store' });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiClientError(0, 'network_error', 'Tidak bisa terhubung ke server. Cek koneksimu lalu coba lagi.');
  }
  if (res.status === 204) return undefined as T;
  let payload: unknown = null;
  const text = await res.text();
  if (text) { try { payload = JSON.parse(text); } catch { payload = null; } }
  if (!res.ok) {
    const errObj = (payload as { error?: { code?: string; message?: string; details?: unknown } } | null)?.error;
    if (res.status === 401 && typeof window !== 'undefined' && !location.pathname.startsWith('/login') && !location.pathname.startsWith('/signup')) {
      window.dispatchEvent(new CustomEvent('peace:unauthorized'));
    }
    throw new ApiClientError(res.status, errObj?.code ?? `http_${res.status}`, errObj?.message ?? 'Terjadi kesalahan. Coba lagi.', errObj?.details, Number(res.headers.get('Retry-After')) || undefined);
  }
  return payload as T;
}

export function asApiError(err: unknown): ApiClientError {
  if (err instanceof ApiClientError) return err;
  if ((err as Error)?.name === 'AbortError') return err as unknown as ApiClientError;
  return new ApiClientError(0, 'unknown', (err as Error)?.message ?? 'Terjadi kesalahan.');
}

export function errMessage(err: unknown): string {
  if (err instanceof ApiClientError) return err.message;
  return (err as Error)?.message ?? 'Terjadi kesalahan.';
}
