'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useDebounced } from '@/lib/client/hooks';
import type { ConversationItem, UserSummary } from '@/lib/client/types';
import { useSession, useToast } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { Modal, Spinner } from '@/components/ui';
import { cn, timeAgo } from '@/lib/utils';

type Tab = 'inbox' | 'requests';
interface Counts { inbox?: number; requests?: number }

export function MessagesClient() {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const [tab, setTab] = useState<Tab>('inbox');
  const [items, setItems] = useState<ConversationItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reqCount, setReqCount] = useState(0);
  const [newOpen, setNewOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;

  const load = useCallback(async (silent: boolean) => {
    try {
      const r = await api<{ items: ConversationItem[] }>(`/api/dm/conversations?tab=${tabRef.current}`);
      setItems(r.items); setError(null);
    } catch (err) { if (!silent) { setError(errMessage(err)); setItems((prev) => prev ?? []); } }
  }, []);

  const loadCounts = useCallback(() => {
    api<{ inbox?: number; requests?: number }>('/api/dm/unread-count').then((c: Counts) => setReqCount(c.requests ?? 0)).catch(() => undefined);
  }, []);

  useEffect(() => { setItems(null); void load(false); }, [tab, load]);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') { void load(true); loadCounts(); }
    }, 10000);
    loadCounts();
    const onBadges = () => { void load(true); loadCounts(); };
    window.addEventListener('peace:badges', onBadges);
    return () => { window.clearInterval(id); window.removeEventListener('peace:badges', onBadges); };
  }, [load, loadCounts]);

  const accept = async (c: ConversationItem, e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    setBusyId(c.id);
    try {
      await api(`/api/dm/conversations/${c.id}/accept`, { method: 'POST' });
      setItems((prev) => (prev ?? []).filter((x) => x.id !== c.id));
      window.dispatchEvent(new CustomEvent('peace:badges'));
      toast.show('Permintaan pesan diterima.');
      router.push(`/messages/${c.id}`);
    } catch (err) { toast.show(errMessage(err), 'error'); setBusyId(null); }
  };

  const hide = async (c: ConversationItem, e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    setBusyId(c.id);
    try {
      await api(`/api/dm/conversations/${c.id}`, { method: 'DELETE' });
      setItems((prev) => (prev ?? []).filter((x) => x.id !== c.id));
      window.dispatchEvent(new CustomEvent('peace:badges'));
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusyId(null); }
  };

  return (
    <div>
      <PageHeader title="Pesan" back="/" actions={
        <button type="button" className="btn btn-filled btn-sm !rounded-full" onClick={() => setNewOpen(true)} aria-label="Pesan baru"><Icon name="edit" size={16} /> <span className="hidden sm:inline">Baru</span></button>
      }>
        <div className="m3-tablist -mx-4 -mb-3" role="tablist" aria-label="Kategori pesan">
          <button type="button" role="tab" aria-selected={tab === 'inbox'} className="m3-tab" onClick={() => setTab('inbox')}>Kotak masuk</button>
          <button type="button" role="tab" aria-selected={tab === 'requests'} className="m3-tab" onClick={() => setTab('requests')}>
            Permintaan{reqCount > 0 ? <span className="ml-1.5 rounded-full bg-primary px-1.5 py-0.5 text-[10px] text-on-primary">{reqCount}</span> : null}
          </button>
        </div>
      </PageHeader>

      {items === null ? (
        <div className="px-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="my-3 flex items-center gap-3"><div className="skeleton h-12 w-12 rounded-full" /><div className="flex-1 space-y-2"><div className="skeleton h-4 w-32" /><div className="skeleton h-3 w-48" /></div></div>)}</div>
      ) : null}
      {items && error ? (
        <div className="flex flex-col items-center gap-3 px-4 py-14 text-center">
          <p className="text-sm text-on-surface-variant">{error}</p>
          <button type="button" className="btn btn-tonal btn-sm" onClick={() => void load(false)}>Coba lagi</button>
        </div>
      ) : null}
      {items && !error && items.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="mail" size={28} /></span>
          <h2 className="text-lg font-semibold">{tab === 'requests' ? 'Tidak ada permintaan' : 'Belum ada percakapan'}</h2>
          <p className="mt-1 max-w-xs text-sm text-on-surface-variant">{tab === 'requests' ? 'Pesan dari akun yang belum kamu ikuti bakal masuk ke sini dulu.' : 'Mulai obrolan dengan seseorang lewat tombol Pesan baru.'}</p>
          {tab === 'inbox' ? <button type="button" className="btn btn-filled btn-sm mt-5" onClick={() => setNewOpen(true)}><Icon name="edit" size={15} /> Pesan baru</button> : null}
        </div>
      ) : null}
      {items && !error && items.length > 0 ? (
        <ul className="divide-y divide-outline-variant/30">
          {items.map((c) => {
            const other = c.participants[0];
            const mine = c.last_message && session ? c.last_message.sender_id === session.id : false;
            const preview = c.last_message ? `${mine ? 'Kamu: ' : ''}${c.last_message.deleted ? 'Pesan ini dihapus' : c.last_message.body || (c.last_message.has_media ? '📷 Foto' : '')}` : 'Belum ada pesan';
            return (
              <li key={c.id} className="relative">
                <Link href={`/messages/${c.id}`} className="flex items-center gap-3 px-4 py-3 pr-4 transition-colors hover:bg-on-surface/[0.03]">
                  {other ? <Avatar user={other} size={48} /> : <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary-container text-on-secondary-container"><Icon name="users" size={20} /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className={cn('truncate text-[15px]', c.unread_count > 0 ? 'font-bold' : 'font-semibold')}>{c.title}</span>
                      <span className="shrink-0 text-xs text-on-surface-variant">{c.last_message_at ? timeAgo(c.last_message_at) : ''}</span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn('truncate text-sm', c.unread_count > 0 ? 'font-medium text-on-surface' : 'text-on-surface-variant')}>{preview}</span>
                      {c.unread_count > 0 ? <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-on-primary">{c.unread_count > 99 ? '99+' : c.unread_count}</span> : null}
                    </span>
                  </span>
                </Link>
                {c.request_state === 'request' ? (
                  <div className="flex justify-end gap-2 px-4 pb-3">
                    <button type="button" className="btn btn-outlined btn-sm" disabled={busyId === c.id} onClick={(e) => void hide(c, e)}>Hapus</button>
                    <button type="button" className="btn btn-filled btn-sm" disabled={busyId === c.id} onClick={(e) => void accept(c, e)}>{busyId === c.id ? <Spinner size={13} /> : null} Terima</button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <NewMessageModal open={newOpen} onClose={() => setNewOpen(false)} onPick={(u) => router.push(`/messages/${u}`)} />
    </div>
  );
}

function NewMessageModal({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (conversationId: string) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 250);
  const [users, setUsers] = useState<UserSummary[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { if (!open) { setQ(''); setUsers(null); setErr(null); } }, [open]);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const url = dq ? `/api/search/users?q=${encodeURIComponent(dq)}` : '/api/suggestions/users?limit=12';
    api<{ items: UserSummary[] }>(url).then((r) => { if (alive) setUsers(r.items); }).catch(() => { if (alive) setUsers([]); });
    return () => { alive = false; };
  }, [dq, open]);

  const pick = async (u: UserSummary) => {
    if (busy) return;
    setBusy(u.username); setErr(null);
    try {
      const r = await api<{ conversation: { id: string } }>('/api/dm/conversations', { body: { usernames: [u.username] } });
      onClose();
      onPick(r.conversation.id);
    } catch (e) { setErr(errMessage(e)); } finally { setBusy(null); }
  };

  return (
    <Modal open={open} onClose={onClose} title="Pesan baru" size="md">
      <div className="flex flex-col gap-3">
        <label className="relative block">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari nama atau username" aria-label="Cari penerima" className="field !h-11 !rounded-full !border-transparent !bg-surface-container-high !pl-11 focus:!border-primary focus:!bg-surface" />
        </label>
        {err ? <p className="text-sm text-error">{err}</p> : null}
        <div className="-mx-2 max-h-[46vh] overflow-y-auto">
          {users === null ? <div className="px-2 py-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton my-2 h-12 w-full" />)}</div> : null}
          {users && users.length === 0 ? <p className="px-2 py-6 text-center text-sm text-on-surface-variant">Tidak ada akun yang cocok.</p> : null}
          {users?.map((u) => (
            <button key={u.id} type="button" onClick={() => void pick(u)} disabled={busy !== null} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-on-surface/[0.05] disabled:opacity-60">
              <Avatar user={u} size={42} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{u.display_name}</span><span className="block truncate text-xs text-on-surface-variant">@{u.username}</span></span>
              {busy === u.username ? <Spinner size={16} /> : <Icon name="mail" size={18} className="text-on-surface-variant" />}
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
