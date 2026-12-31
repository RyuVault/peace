'use client';

import { useState } from 'react';
import type { PostView } from '@/lib/client/types';
import { usePaged } from '@/lib/client/hooks';
import { useComposer } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { PostList } from '@/components/post-list';
import { formatCount } from '@/lib/utils';

type Tab = 'top' | 'latest' | 'media';
const LABEL: Record<Tab, string> = { top: 'Teratas', latest: 'Terbaru', media: 'Media' };

export function HashtagClient({ tag }: { tag: string }) {
  const [tab, setTab] = useState<Tab>('top');
  const composer = useComposer();
  const state = usePaged<PostView>((cursor) => {
    const p = new URLSearchParams({ tab });
    if (cursor) p.set('cursor', cursor);
    return `/api/hashtags/${encodeURIComponent(tag)}/posts?${p.toString()}`;
  }, [tag, tab]);

  return (
    <div>
      <PageHeader title={`#${tag}`} subtitle="Tagar" back="/explore" />
      <div className="m3-tablist" role="tablist" aria-label="Urutan post">
        {(Object.keys(LABEL) as Tab[]).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className="m3-tab" onClick={() => setTab(t)}>{LABEL[t]}</button>)}
      </div>
      <div className="flex items-center justify-between gap-3 border-b border-outline-variant/40 px-4 py-3">
        <p className="text-sm text-on-surface-variant">{state.status === 'loading' ? 'Memuat post…' : `${formatCount(state.items.length)}${state.hasMore ? '+' : ''} post tampil`}</p>
        <button type="button" className="btn btn-tonal btn-sm" onClick={() => composer.openComposer()}>Tulis dengan #{tag}</button>
      </div>
      <PostList state={state} onReply={(p) => composer.openComposer({ replyTo: p })} empty={{ icon: 'hash', title: `Belum ada post dengan #${tag}`, text: 'Mulai percakapan dengan tagar ini.', action: <button type="button" className="btn btn-filled btn-sm" onClick={() => composer.openComposer()}>Tulis post</button> }} />
    </div>
  );
}
