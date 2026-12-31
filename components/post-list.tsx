'use client';

import type { ReactNode } from 'react';
import type { PagedState } from '@/lib/client/hooks';
import type { PostView } from '@/lib/client/types';
import { PostCard } from './post-card';
import { EmptyState, ErrorState, PostSkeleton, Spinner } from './ui';
import type { IconName } from './icon';

export function PostList({ state, empty, onReply }: {
  state: PagedState<PostView>;
  empty?: { icon?: IconName; title: string; text?: string; action?: ReactNode };
  onReply?: (post: PostView) => void;
}) {
  const { items, status, error, hasMore, loadingMore, loadMore, reload, setItems } = state;
  if (status === 'loading' && items.length === 0) {
    return <div>{Array.from({ length: 4 }).map((_, i) => <PostSkeleton key={i} />)}</div>;
  }
  if (status === 'error' && items.length === 0) return <ErrorState error={error} onRetry={reload} />;
  if (items.length === 0) {
    return <EmptyState icon={empty?.icon ?? 'message'} title={empty?.title ?? 'Belum ada post'} text={empty?.text} action={empty?.action} />;
  }
  const onUpdate = (np: PostView) => setItems((prev) => prev.map((p) => (p.id === np.id ? { ...p, ...np, reposter: p.reposter } : p)));
  const onRemove = (id: string) => setItems((prev) => prev.filter((p) => p.id !== id));
  return (
    <div>
      {items.map((post) => (
        <div key={`${post.reposter?.id ?? ''}:${post.id}`} className="border-b border-outline-variant/40">
          <PostCard post={post} onUpdate={onUpdate} onRemove={onRemove} onReply={onReply} />
        </div>
      ))}
      {hasMore ? (
        <div className="flex justify-center py-5">
          <button type="button" className="btn btn-tonal btn-sm" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? <Spinner size={14} /> : null} Muat lagi
          </button>
        </div>
      ) : null}
      {status === 'error' && items.length > 0 ? <p className="px-4 py-3 text-center text-xs text-error">Gagal memuat halaman berikutnya. Coba lagi.</p> : null}
    </div>
  );
}
