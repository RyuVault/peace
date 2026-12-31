'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { api, asApiError, type ApiClientError } from './api';

export type LoadStatus = 'loading' | 'idle' | 'error' | 'done';

// Data tunggal (GET) dengan sinyal abort otomatis.
export function useApiData<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [status, setStatus] = useState<LoadStatus>(url ? 'loading' : 'idle');
  const [error, setError] = useState<ApiClientError | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!url) { setStatus('idle'); return; }
    const ctrl = new AbortController();
    setStatus((s) => (s === 'loading' ? s : 'loading'));
    setError(null);
    api<T>(url, { signal: ctrl.signal })
      .then((res) => { if (!ctrl.signal.aborted) { setData(res); setStatus('done'); } })
      .catch((err) => { if (ctrl.signal.aborted) return; const e = asApiError(err); if (e.status === 0 && !(err as Error)) return; setError(e); setStatus('error'); });
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, tick, ...deps]);
  return { data, status, error, reload, setData };
}

export interface PagedState<T> {
  items: T[]; status: LoadStatus; error: ApiClientError | null; hasMore: boolean;
  loadingMore: boolean; reload: () => void; loadMore: () => void; setItems: React.Dispatch<React.SetStateAction<T[]>>;
}

// Daftar ber-cursor. `getUrl(null)` = halaman pertama; kembalikan null untuk menonaktifkan.
export function usePaged<T>(getUrl: (cursor: string | null) => string | null, deps: unknown[]): PagedState<T> {
  const [items, setItems] = useState<T[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<ApiClientError | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [tick, setTick] = useState(0);
  const gen = useRef(0);
  const cursor = useRef<string | null>(null);
  const urlFn = useRef(getUrl);
  urlFn.current = getUrl;
  const loadingRef = useRef(false);

  const fetchPage = useCallback(async (reset: boolean) => {
    const first = reset;
    const url = urlFn.current(first ? null : cursor.current);
    if (!url) { if (first) { setItems([]); setStatus('idle'); } return; }
    if (loadingRef.current && !first) return;
    const my = first ? ++gen.current : gen.current;
    loadingRef.current = true;
    if (first) { setStatus('loading'); setError(null); } else setLoadingMore(true);
    try {
      const res = await api<{ items: T[]; next_cursor: string | null }>(url);
      if (my !== gen.current) return;
      cursor.current = res.next_cursor;
      setHasMore(Boolean(res.next_cursor));
      setItems(first ? res.items : (prev) => [...prev, ...res.items]);
      setStatus(res.next_cursor ? 'idle' : 'done');
    } catch (err) {
      if (my !== gen.current) return;
      const e = asApiError(err);
      if (!first) { setLoadingMore(false); loadingRef.current = false; return; }
      setError(e); setStatus('error');
    } finally {
      loadingRef.current = false; setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    cursor.current = null; setHasMore(false); setItems([]);
    void fetchPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const loadMore = useCallback(() => { void fetchPage(false); }, [fetchPage]);
  return { items, status, error, hasMore, loadingMore, reload, loadMore, setItems };
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => { const id = window.setTimeout(() => setV(value), ms); return () => window.clearTimeout(id); }, [value, ms]);
  return v;
}

export function useInterval(cb: () => void, ms: number | null) {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (ms === null) return;
    const id = window.setInterval(() => ref.current(), ms);
    return () => window.clearInterval(id);
  }, [ms]);
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

export function useOnClickOutside<T extends HTMLElement>(ref: React.RefObject<T | null>, handler: () => void, active = true) {
  const h = useRef(handler); h.current = handler;
  useEffect(() => {
    if (!active) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) h.current();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') h.current(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); document.removeEventListener('keydown', onKey); };
  }, [ref, active]);
}

// Event bus kecil untuk sinkron antar-komponen (post dibuat, tema berubah, dll).
export function emit(name: string, detail?: unknown) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(name, { detail }));
}
export function useBus(name: string, handler: (detail: unknown) => void) {
  const ref = useRef(handler); ref.current = handler;
  useEffect(() => {
    const fn = (e: Event) => ref.current((e as CustomEvent).detail);
    window.addEventListener(name, fn);
    return () => window.removeEventListener(name, fn);
  }, [name]);
}
