'use client';

import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { usePaged } from '@/lib/client/hooks';
import type { PostView } from '@/lib/client/types';
import { useComposer, useSession } from '@/components/providers';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { PostList } from '@/components/post-list';
import { PageHeader } from '@/components/app-shell';

type Tab = 'for-you' | 'following';

export function HomeFeed() {
  const session = useSession();
  const composer = useComposer();
  const [tab, setTab] = useState<Tab>('for-you');
  const [newCount, setNewCount] = useState(0);
  const [since, setSince] = useState(() => new Date().toISOString());
  const state = usePaged<PostView>((cursor) => `/api/timeline/${tab}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, [tab]);
  const { reload, setItems } = state;

  // Post baru dari composer langsung masuk ke atas feed "Untuk kamu".
  useEffect(() => {
    const onCreated = (e: Event) => {
      const post = (e as CustomEvent<PostView>).detail;
      if (!post || tab !== 'for-you') return;
      if (post.in_reply_to_post_id || post.quoted_post_id) return;
      setItems((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
    };
    window.addEventListener('peace:post-created', onCreated);
    return () => window.removeEventListener('peace:post-created', onCreated);
  }, [setItems, tab]);

  const checkNew = useCallback(async () => {
    try {
      const r = await api<{ count: number }>(`/api/timeline/new-count?since=${encodeURIComponent(since)}`);
      setNewCount(r.count);
    } catch { /* cek berikutnya saja */ }
  }, [since]);

  useEffect(() => {
    setNewCount(0);
    const id = window.setInterval(checkNew, 25000);
    const onVisible = () => { if (document.visibilityState === 'visible') void checkNew(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', onVisible); };
  }, [checkNew]);

  const refresh = () => {
    setSince(new Date().toISOString());
    setNewCount(0);
    reload();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div>
      <PageHeader title="Beranda">
        <div className="m3-tablist -mx-4" role="tablist" aria-label="Timeline">
          <button type="button" role="tab" aria-selected={tab === 'for-you'} className="m3-tab" onClick={() => setTab('for-you')}>Untuk kamu</button>
          <button type="button" role="tab" aria-selected={tab === 'following'} className="m3-tab" onClick={() => setTab('following')}>Mengikuti</button>
        </div>
      </PageHeader>

      {session ? (
        <button type="button" onClick={() => composer.openComposer()} className="flex w-full items-start gap-3 border-b border-outline-variant/40 px-4 py-3 text-left transition-colors hover:bg-on-surface/[0.03]">
          <Avatar user={session} size={44} />
          <span className="flex-1 pt-2 text-[15px] text-on-surface-variant">Apa yang lagi terjadi?</span>
          <span className="btn btn-tonal btn-sm mt-1 !rounded-full">Post</span>
        </button>
      ) : null}

      <button type="button" onClick={() => composer.openComposer()} className="flex w-full items-center gap-3 border-b border-outline-variant/40 px-4 py-2.5 text-sm font-medium text-primary hover:bg-primary/[0.04] md:hidden">
        <Icon name="sparkles" size={18} /> Mulai utas atau polling
      </button>

      <div className="relative">
        {newCount > 0 ? (
          <div className="pointer-events-none sticky top-[57px] z-20 flex justify-center pt-3">
            <button type="button" onClick={refresh} className="pointer-events-auto btn btn-filled btn-sm !rounded-full shadow-lg animate-fade-up">
              <Icon name="arrow-up" size={15} /> {newCount} post baru
            </button>
          </div>
        ) : null}
        <PostList state={state} onReply={(p) => composer.openComposer({ replyTo: p })} empty={tab === 'for-you'
          ? { icon: 'sparkles', title: 'Belum ada post di sini', text: 'Jadi yang pertama memulai percakapan.', action: <button type="button" className="btn btn-filled btn-sm" onClick={() => composer.openComposer()}>Tulis post</button> }
          : { icon: 'users', title: 'Timeline Mengikuti masih kosong', text: 'Ikuti beberapa orang supaya post mereka muncul di sini.', action: <a href="/explore" className="btn btn-tonal btn-sm">Cari orang</a> }} />
      </div>
    </div>
  );
}
