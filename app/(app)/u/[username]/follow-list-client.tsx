'use client';

import { useState } from 'react';
import { useDebounced, usePaged } from '@/lib/client/hooks';
import type { UserSummary } from '@/lib/client/types';
import { PageHeader } from '@/components/app-shell';
import { Icon } from '@/components/icon';
import { UserRow } from '@/components/user-row';
import { EmptyState, ErrorState, Spinner } from '@/components/ui';

type UserListItem = UserSummary & { followed_by_viewer?: boolean };

export function FollowListClient({ username, kind }: { username: string; kind: 'followers' | 'following' }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 250);
  const state = usePaged<UserListItem>((cursor) => {
    const p = new URLSearchParams();
    if (cursor) p.set('cursor', cursor);
    if (dq) p.set('q', dq);
    const qs = p.toString();
    return `/api/users/${encodeURIComponent(username)}/${kind}${qs ? `?${qs}` : ''}`;
  }, [username, kind, dq]);
  const { items, status, error, hasMore, loadingMore, loadMore, reload } = state;

  const title = kind === 'followers' ? 'Pengikut' : 'Mengikuti';
  return (
    <div>
      <PageHeader title={title} subtitle={`@${username}`} back={`/u/${username}`}>
        <label className="relative block">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Cari di ${title.toLowerCase()}`} aria-label={`Cari ${title.toLowerCase()}`} className="field !h-11 !rounded-full !border-transparent !bg-surface-container-high !pl-11 focus:!border-primary focus:!bg-surface" />
        </label>
      </PageHeader>
      {status === 'loading' && items.length === 0 ? <div className="px-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton my-3 h-14 w-full" />)}</div> : null}
      {status === 'error' && items.length === 0 ? <ErrorState error={error} onRetry={reload} /> : null}
      {status !== 'loading' && items.length === 0 ? (
        <EmptyState icon="users" title={dq ? `Tidak ada yang cocok dengan "${dq}"` : kind === 'followers' ? 'Belum ada pengikut' : 'Belum mengikuti siapa pun'} text={dq ? undefined : kind === 'followers' ? 'Saat orang lain mengikuti akun ini, mereka muncul di sini.' : 'Akun yang diikuti bakal tampil di halaman ini.'} />
      ) : null}
      {items.map((u) => <UserRow key={u.id} user={u} following={u.followed_by_viewer ? 'accepted' : 'none'} />)}
      {hasMore ? <div className="flex justify-center py-4"><button type="button" className="btn btn-tonal btn-sm" onClick={loadMore} disabled={loadingMore}>{loadingMore ? <Spinner size={14} /> : null} Muat lagi</button></div> : null}
    </div>
  );
}
