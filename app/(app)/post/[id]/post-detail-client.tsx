'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errMessage } from '@/lib/client/api';
import { useApiData, usePaged } from '@/lib/client/hooks';
import type { PostView } from '@/lib/client/types';
import { useComposer, useSession } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { PostCard } from '@/components/post-card';
import { PostList } from '@/components/post-list';
import { Skeleton } from '@/components/ui';
import { formatCount } from '@/lib/utils';

interface PostRes { post: PostView; viewer_state: { liked: boolean; reposted: boolean; bookmarked: boolean } }

export function PostDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const session = useSession();
  const composer = useComposer();
  const [sort, setSort] = useState<'relevant' | 'latest'>('relevant');
  const [gone, setGone] = useState(false);
  const q = useApiData<PostRes>(`/api/posts/${encodeURIComponent(id)}`, [id]);
  const anc = useApiData<{ items: PostView[] }>(`/api/posts/${encodeURIComponent(id)}/thread`, [id]);
  const replies = usePaged<PostView>((cursor) => {
    const p = new URLSearchParams({ sort });
    if (cursor) p.set('cursor', cursor);
    return `/api/posts/${encodeURIComponent(id)}/replies?${p.toString()}`;
  }, [id, sort]);
  const { setItems: setReplyItems, reload: reloadReplies } = replies;

  const updatePost = (np: PostView) => q.setData((prev) => (prev ? { ...prev, post: { ...prev.post, ...np } } : prev));

  if (gone) {
    return (
      <div>
        <PageHeader title="Post" back="/" />
        <div className="px-6 py-16 text-center">
          <h2 className="text-lg font-semibold">Post sudah dihapus</h2>
          <p className="mt-1 text-sm text-on-surface-variant">Post ini tidak lagi tersedia.</p>
          <Link href="/" className="btn btn-tonal btn-sm mt-5">Kembali ke beranda</Link>
        </div>
      </div>
    );
  }

  if (q.status === 'loading' && !q.data) {
    return (
      <div>
        <PageHeader title="Post" back="/" />
        <div className="px-4 py-4">
          <div className="flex gap-3"><Skeleton className="h-11 w-11 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-40 w-full rounded-2xl" /></div></div>
        </div>
      </div>
    );
  }

  if (q.status === 'error' || !q.data) {
    return (
      <div>
        <PageHeader title="Post" back="/" />
        <div className="px-6 py-16 text-center">
          <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="message" size={28} /></span>
          <h2 className="text-lg font-semibold">Post tidak bisa ditampilkan</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{errMessage(q.error)}</p>
          <Link href="/" className="btn btn-tonal btn-sm mt-5">Kembali ke beranda</Link>
        </div>
      </div>
    );
  }

  const post = q.data.post;
  const ancestors = anc.data?.items ?? [];

  return (
    <div>
      <PageHeader title="Post" subtitle={post.author.display_name} back="/" />
      {ancestors.length > 0 ? (
        <div className="border-b border-outline-variant/40">
          {ancestors.map((a) => (
            <div key={a.id} className="relative">
              <PostCard post={a} onReply={(p) => composer.openComposer({ replyTo: p })} onUpdate={(np) => { if (np.id === post.id) updatePost(np); else q.reload(); }} />
              {!a.in_reply_to_post_id ? <Link href={`/post/${a.id}`} className="block border-t border-outline-variant/30 px-4 py-2 text-xs font-medium text-primary hover:bg-primary/[0.04]">Lihat utas lengkap</Link> : null}
            </div>
          ))}
        </div>
      ) : null}

      <div className="border-b border-outline-variant/40">
        <PostCard post={post} detail onUpdate={updatePost} onReply={(p) => composer.openComposer({ replyTo: p })} onRemove={() => { setGone(true); router.refresh(); }} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-3 text-[13px] text-on-surface-variant">
          <span>{formatCount(post.metrics.like_count)} suka</span>
          <span>{formatCount(post.metrics.repost_count)} unggahan ulang</span>
          <span>{formatCount(post.metrics.quote_count)} kutipan</span>
          <span>{formatCount(post.metrics.view_count)} dilihat</span>
          {post.metrics.bookmark_count > 0 ? <span>{formatCount(post.metrics.bookmark_count)} bookmark</span> : null}
        </div>
      </div>

      {session ? (
        <div className="flex items-center gap-3 border-b border-outline-variant/40 px-4 py-3">
          <Avatar user={session} size={38} />
          <button type="button" onClick={() => composer.openComposer({ replyTo: post, onDone: (np) => { if (np) { setReplyItems((prev) => [np, ...prev]); q.setData((prev) => (prev ? { ...prev, post: { ...prev.post, metrics: { ...prev.post.metrics, reply_count: prev.post.metrics.reply_count + 1 } } } : prev)); } } })} className="flex-1 rounded-full bg-surface-container-high px-4 py-2.5 text-left text-sm text-on-surface-variant transition-colors hover:bg-surface-container-highest">
            Post balasanmu
          </button>
          <button type="button" className="btn btn-filled btn-sm !rounded-full" onClick={() => composer.openComposer({ replyTo: post, onDone: (np) => { if (np) setReplyItems((prev) => [np, ...prev]); } })}>Balas</button>
        </div>
      ) : null}

      <div className="flex items-center justify-between border-b border-outline-variant/40 px-4 py-2">
        <h2 className="text-sm font-semibold text-on-surface-variant">Balasan</h2>
        <div className="flex gap-1 rounded-full bg-surface-container p-0.5" role="tablist" aria-label="Urutkan balasan">
          <button type="button" role="tab" aria-selected={sort === 'relevant'} onClick={() => setSort('relevant')} className={`rounded-full px-3 py-1 text-xs font-medium ${sort === 'relevant' ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'}`}>Terkait</button>
          <button type="button" role="tab" aria-selected={sort === 'latest'} onClick={() => setSort('latest')} className={`rounded-full px-3 py-1 text-xs font-medium ${sort === 'latest' ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'}`}>Terbaru</button>
        </div>
      </div>

      <PostList state={replies} onReply={(p) => composer.openComposer({ replyTo: p, onDone: (np) => { if (np) reloadReplies(); } })}
        empty={{ icon: 'reply', title: 'Belum ada balasan', text: 'Jadi yang pertama membalas post ini.' }} />
    </div>
  );
}
