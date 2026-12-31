'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { usePaged } from '@/lib/client/hooks';
import type { NotificationItem, UserSummary } from '@/lib/client/types';
import { PageHeader } from '@/components/app-shell';
import { Avatar, AvatarStack } from '@/components/avatar';
import { Icon, type IconName } from '@/components/icon';
import { InlineMessage, Spinner } from '@/components/ui';
import { cn, timeAgo } from '@/lib/utils';

type Tab = 'all' | 'mentions';
interface FollowReq { user: UserSummary; requested_at: string }

const TYPE_META: Record<string, { icon: IconName; verb: string; tone: string }> = {
  like: { icon: 'heart', verb: 'menyukai post kamu', tone: 'text-error' },
  reply: { icon: 'reply', verb: 'membalas post kamu', tone: 'text-primary' },
  repost: { icon: 'repost', verb: 'mengunggah ulang post kamu', tone: 'text-primary' },
  quote: { icon: 'quote', verb: 'mengutip post kamu', tone: 'text-primary' },
  follow: { icon: 'user-plus', verb: 'mulai mengikuti kamu', tone: 'text-primary' },
  mention: { icon: 'at', verb: 'menyebut kamu', tone: 'text-tertiary' },
  follow_accepted: { icon: 'user-check', verb: 'menerima permintaan ikutmu', tone: 'text-primary' },
  follow_request: { icon: 'user-plus', verb: 'minta izin mengikuti kamu', tone: 'text-primary' },
  poll_ended: { icon: 'poll', verb: 'Polling yang kamu ikuti sudah berakhir', tone: 'text-tertiary' },
};

export function NotificationsClient() {
  const [tab, setTab] = useState<Tab>('all');
  const [requests, setRequests] = useState<FollowReq[] | null>(null);
  const [reqBusy, setReqBusy] = useState<string | null>(null);
  const [reqError, setReqError] = useState<string | null>(null);
  const state = usePaged<NotificationItem>((cursor) => {
    const p = new URLSearchParams({ tab });
    if (cursor) p.set('cursor', cursor);
    return `/api/notifications?${p.toString()}`;
  }, [tab]);
  const { items, status, error, hasMore, loadingMore, loadMore, reload, setItems } = state;

  const loadRequests = useCallback(() => {
    api<{ items: FollowReq[] }>('/api/me/follow-requests').then((r) => setRequests(r.items)).catch(() => setRequests([]));
  }, []);
  useEffect(() => { if (tab === 'all') loadRequests(); }, [tab, loadRequests]);

  // Tandai terbaca setelah daftar tampil, lalu kabari badge di shell.
  useEffect(() => {
    if (status === 'loading') return;
    if (!items.some((n) => n.unread)) return;
    const t = window.setTimeout(() => {
      api('/api/notifications/read', { body: {} }).then(() => {
        setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
        window.dispatchEvent(new CustomEvent('peace:badges'));
      }).catch(() => undefined);
    }, 600);
    return () => window.clearTimeout(t);
  }, [items, status, setItems]);

  const decide = async (u: FollowReq, accept: boolean) => {
    setReqBusy(u.user.username); setReqError(null);
    try {
      if (accept) await api(`/api/follow-requests/${encodeURIComponent(u.user.username)}/accept`, { method: 'POST' });
      else await api(`/api/follow-requests/${encodeURIComponent(u.user.username)}`, { method: 'DELETE' });
      setRequests((prev) => (prev ?? []).filter((r) => r.user.username !== u.user.username));
      window.dispatchEvent(new CustomEvent('peace:badges'));
      if (accept) reload();
    } catch (err) { setReqError((err as Error).message || 'Gagal memproses permintaan.'); } finally { setReqBusy(null); }
  };

  return (
    <div>
      <PageHeader title="Notifikasi" back="/" />
      <div className="m3-tablist" role="tablist" aria-label="Jenis notifikasi">
        <button type="button" role="tab" aria-selected={tab === 'all'} className="m3-tab" onClick={() => setTab('all')}>Semua</button>
        <button type="button" role="tab" aria-selected={tab === 'mentions'} className="m3-tab" onClick={() => setTab('mentions')}>Sebutan</button>
      </div>

      {tab === 'all' && requests && requests.length > 0 ? (
        <section aria-labelledby="req-head" className="border-b border-outline-variant/40 bg-surface-container-low/60 py-2">
          <h2 id="req-head" className="flex items-center gap-2 px-4 py-1 text-sm font-semibold"><Icon name="lock" size={15} /> Permintaan mengikuti <span className="rounded-full bg-primary px-2 text-xs text-on-primary">{requests.length}</span></h2>
          {reqError ? <div className="px-4 py-1"><InlineMessage tone="error">{reqError}</InlineMessage></div> : null}
          {requests.map((r) => (
            <div key={r.user.id} className="flex items-center gap-3 px-4 py-2.5">
              <Link href={`/u/${r.user.username}`}><Avatar user={r.user} size={42} /></Link>
              <Link href={`/u/${r.user.username}`} className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">{r.user.display_name}</span>
                <span className="block truncate text-xs text-on-surface-variant">@{r.user.username} · {timeAgo(r.requested_at)}</span>
              </Link>
              <button type="button" className="btn btn-filled btn-sm" disabled={reqBusy === r.user.username} onClick={() => void decide(r, true)}>{reqBusy === r.user.username ? <Spinner size={13} /> : 'Terima'}</button>
              <button type="button" className="btn btn-outlined btn-sm" disabled={reqBusy === r.user.username} onClick={() => void decide(r, false)}>Tolak</button>
            </div>
          ))}
        </section>
      ) : null}

      {status === 'loading' && items.length === 0 ? (
        <div className="px-4 py-3">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton my-2 h-16 w-full" />)}</div>
      ) : null}
      {status === 'error' && items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <p className="text-sm text-on-surface-variant">Gagal memuat notifikasi.</p>
          <button type="button" className="btn btn-tonal btn-sm" onClick={reload}>Coba lagi</button>
        </div>
      ) : null}
      {status !== 'loading' && items.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="bell" size={28} /></span>
          <h2 className="text-lg font-semibold">{tab === 'mentions' ? 'Belum ada sebutan' : 'Tenang, belum ada notifikasi'}</h2>
          <p className="mt-1 max-w-xs text-sm text-on-surface-variant">{tab === 'mentions' ? 'Saat seseorang menyebut @username-mu, muncul di sini.' : 'Interaksi dengan post dan akunmu bakal tampil di halaman ini.'}</p>
        </div>
      ) : null}
      <ul>
        {items.map((n) => <NotificationRow key={`${n.latest_id}-${n.group_key}`} item={n} />)}
      </ul>
      {hasMore ? <div className="flex justify-center py-4"><button type="button" className="btn btn-tonal btn-sm" onClick={loadMore} disabled={loadingMore}>{loadingMore ? <Spinner size={14} /> : null} Muat lagi</button></div> : null}
    </div>
  );
}

function NotificationRow({ item }: { item: NotificationItem }) {
  const meta = TYPE_META[item.type] ?? { icon: 'bell' as IconName, verb: 'berinteraksi denganmu', tone: 'text-primary' };
  const actors = item.actors ?? (item.last_actor ? [item.last_actor] : []);
  const first = actors[0] ?? item.last_actor;
  const href = item.post_id ? `/post/${item.post_id}` : first ? `/u/${first.username}` : '/notifications';
  const others = item.count > 1 ? ` dan ${item.count - 1} lainnya` : '';
  return (
    <li>
      <Link href={href} className={cn('flex gap-3 px-4 py-3.5 transition-colors hover:bg-on-surface/[0.03]', item.unread && 'bg-primary/[0.06]')}>
        <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-container-high', meta.tone)}>
          <Icon name={meta.icon} size={17} filled={item.type === 'like'} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            {actors.length > 1 ? <AvatarStack users={actors} size={24} max={3} /> : first ? <Avatar user={first} size={26} /> : null}
            <span className="text-xs text-on-surface-variant">{timeAgo(item.created_at)}</span>
            {item.unread ? <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="Belum dibaca" /> : null}
          </span>
          <span className="mt-1 block text-sm leading-snug">
            {first ? <span className="font-semibold">{first.display_name}</span> : null}{others} <span className="text-on-surface-variant">{meta.verb}</span>
          </span>
          {item.post ? (
            <span className="mt-1 line-clamp-2 block text-sm text-on-surface-variant">{item.post.body || (item.post.media.length ? '📷 Media' : item.post.poll ? '📊 Polling' : '(post tanpa teks)')}</span>
          ) : null}
        </span>
        {item.post?.media[0]?.thumb_url || item.post?.media[0]?.url ? <span className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-surface-container"><img src={item.post.media[0].thumb_url ?? item.post.media[0].url ?? ''} alt="" className="h-full w-full object-cover" loading="lazy" /></span> : null}
      </Link>
    </li>
  );
}
