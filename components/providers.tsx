'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from './icon';
import { Modal } from './ui';
import { Composer, type DraftItem } from './composer';
import type { PostView, SessionInfo } from '@/lib/client/types';

// ── Tema: mode (system/light/dark), seed color, skala teks ──────────────────
export type ThemeMode = 'system' | 'light' | 'dark';
export type SeedName = 'jade' | 'clay' | 'amber' | 'plum' | 'slate';
interface ThemeValue {
  mode: ThemeMode; seed: SeedName; scale: number; resolved: 'light' | 'dark';
  setMode: (m: ThemeMode) => void; setSeed: (s: SeedName) => void; setScale: (n: number) => void;
}
const ThemeCtx = createContext<ThemeValue | null>(null);
export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeCtx);
  if (!ctx) throw new Error('useTheme harus di dalam AppProviders');
  return ctx;
}
const STORAGE_KEY = 'peace.ui';

function applyTheme(resolved: 'light' | 'dark', seed: SeedName, scale: number) {
  const el = document.documentElement;
  el.dataset.theme = resolved;
  el.dataset.seed = seed;
  el.style.setProperty('--text-scale', `${scale}%`);
  el.style.colorScheme = resolved;
}

function ThemeProvider({ initial, children }: { initial: { mode: ThemeMode; seed: SeedName; scale: number }; children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(initial.mode);
  const [seed, setSeedState] = useState<SeedName>(initial.seed);
  const [scale, setScaleState] = useState<number>(initial.scale);
  const [systemDark, setSystemDark] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const on = () => setSystemDark(mq.matches);
    mq.addEventListener('change', on);
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<{ mode: ThemeMode; seed: SeedName; scale: number }>;
        if (saved.mode) setModeState(saved.mode);
        if (saved.seed) setSeedState(saved.seed);
        if (typeof saved.scale === 'number') setScaleState(saved.scale);
      }
    } catch { /* localStorage bisa diblokir */ }
    setHydrated(true);
    return () => mq.removeEventListener('change', on);
  }, []);

  const resolved: 'light' | 'dark' = mode === 'system' ? (systemDark ? 'dark' : 'light') : mode;

  useEffect(() => {
    applyTheme(resolved, seed, scale);
    if (!hydrated) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode, seed, scale })); } catch { /* abaikan */ }
  }, [resolved, seed, scale, mode, hydrated]);

  const setMode = useCallback((m: ThemeMode) => setModeState(m), []);
  const setSeed = useCallback((s: SeedName) => setSeedState(s), []);
  const setScale = useCallback((n: number) => setScaleState(n), []);
  const value = useMemo<ThemeValue>(() => ({ mode, seed, scale, resolved, setMode, setSeed, setScale }), [mode, seed, scale, resolved, setMode, setSeed, setScale]);
  return <ThemeCtx.Provider value={value}>{children}</ThemeCtx.Provider>;
}

// ── Toast / snackbar ─────────────────────────────────────────────────────────
interface ToastItem { id: number; message: string; tone: 'default' | 'error' }
interface ToastValue { show: (message: string, tone?: 'default' | 'error') => void }
const ToastCtx = createContext<ToastValue | null>(null);
export function useToast(): ToastValue {
  const ctx = useContext(ToastCtx);
  if (!ctx) throw new Error('useToast harus di dalam AppProviders');
  return ctx;
}
function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const show = useCallback((message: string, tone: 'default' | 'error' = 'default') => {
    const id = ++seq.current;
    setItems((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), 3800);
  }, []);
  const value = useMemo(() => ({ show }), [show]);
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[120] flex flex-col items-center gap-2 px-4 sm:bottom-8" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`animate-fade-up pointer-events-auto max-w-md rounded-2xl px-4 py-3 text-sm shadow-lg ${t.tone === 'error' ? 'bg-error-container text-on-error-container' : 'bg-inverse-surface text-inverse-on-surface'}`}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ── Sesi viewer ──────────────────────────────────────────────────────────────
const SessionCtx = createContext<SessionInfo | null>(null);
export function useSession(): SessionInfo | null { return useContext(SessionCtx); }

// ── Composer global ──────────────────────────────────────────────────────────
export interface ComposerRequest {
  replyTo?: PostView | null; quoted?: PostView | null; edit?: PostView | null;
  draft?: { id: string; items: unknown } | null;
  onDone?: (post: PostView | null) => void;
}
interface ComposerValue { openComposer: (req?: ComposerRequest) => void }
const ComposerCtx = createContext<ComposerValue | null>(null);
export function useComposer(): ComposerValue {
  const ctx = useContext(ComposerCtx);
  if (!ctx) throw new Error('useComposer harus di dalam AppProviders');
  return ctx;
}
function ComposerProvider({ children }: { children: ReactNode }) {
  const [req, setReq] = useState<ComposerRequest | null>(null);
  const [open, setOpen] = useState(false);
  const openComposer = useCallback((r: ComposerRequest = {}) => { setReq(r); setOpen(true); }, []);
  const close = useCallback(() => { setOpen(false); const cb = req?.onDone; setReq(null); cb?.(null); }, [req]);
  const done = useCallback((post: PostView | null) => {
    const cb = req?.onDone;
    setOpen(false); setReq(null);
    if (post) window.dispatchEvent(new CustomEvent('peace:post-created', { detail: post }));
    cb?.(post);
  }, [req]);
  const value = useMemo(() => ({ openComposer }), [openComposer]);
  const title = req?.edit ? 'Edit post' : req?.replyTo ? 'Balas post' : req?.quoted ? 'Kutip post' : 'Post baru';
  return (
    <ComposerCtx.Provider value={value}>
      {children}
      <Modal open={open && Boolean(req)} onClose={close} title={title} size={req?.replyTo || req?.quoted ? 'md' : 'md'}>
        {req ? (
          <Composer
            key={`${req.edit?.id ?? req.replyTo?.id ?? req.quoted?.id ?? req.draft?.id ?? 'new'}`}
            replyTo={req.replyTo} quoted={req.quoted} editPost={req.edit}
            draft={req.draft ? { id: req.draft.id, items: req.draft.items as DraftItem[] } : null}
            onClose={close} onDone={done} autoFocus
          />
        ) : null}
      </Modal>
    </ComposerCtx.Provider>
  );
}

// ── Root providers ───────────────────────────────────────────────────────────
export function AppProviders({ session, initialTheme, children }: {
  session: SessionInfo | null;
  initialTheme: { mode: ThemeMode; seed: SeedName; scale: number };
  children: ReactNode;
}) {
  const router = useRouter();
  useEffect(() => {
    const onUnauthorized = () => { router.replace('/login'); };
    window.addEventListener('peace:unauthorized', onUnauthorized);
    return () => window.removeEventListener('peace:unauthorized', onUnauthorized);
  }, [router]);
  return (
    <SessionCtx.Provider value={session}>
      <ThemeProvider initial={initialTheme}>
        <ToastProvider>
          <ComposerProvider>{children}</ComposerProvider>
        </ToastProvider>
      </ThemeProvider>
    </SessionCtx.Provider>
  );
}

export function ComposerIcon() { return <Icon name="edit" size={20} />; }
