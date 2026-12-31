'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/client/api';
import { useApiData, useDebounced, usePaged } from '@/lib/client/hooks';
import type { PostView, UserSummary } from '@/lib/client/types';
import { PageHeader } from '@/components/app-shell';
import { Icon } from '@/components/icon';
import { PostList } from '@/components/post-list';
import { UserRow } from '@/components/user-row';
import { EmptyState, ErrorState, PostSkeleton, Spinner } from '@/components/ui';
import { TOPICS } from '@/lib/constants';
import { formatCount } from '@/lib/utils';

type Tab = 'top' | 'latest' | 'media' | 'people';
const TAB_LABEL: Record<Tab, string> = { top: 'Teratas', latest: 'Terbaru', media: 'Media', people: 'Orang' };
const CATEGORY_LABEL: Record<string, string> = {
  all: 'Semua', tech: 'Teknologi', news: 'Berita', sports: 'Olahraga', entertainment: 'Hiburan', music: 'Musik', art: 'Seni',
  gaming: 'Gaming', food: 'Kuliner', travel: 'Perjalanan', science: 'Sains', politics: 'Politik', business: 'Bisnis',
};

interface Trend { tag: string; post_count: number }
interface SuggestRes { users?: UserSummary[]; hashtags?: { tag: string; count?: number }[] }

export function ExploreClient() {
  const router = useRouter();
  const sp = useSearchParams();
  const initialQ = sp.get('q') ?? '';
  const initialTab = (sp.get('tab') as Tab | null) ?? 'top';
  const [q, setQ] = useState(initialQ);
  const [tab, setTab] = useState<Tab>(['top', 'latest', 'media', 'people'].includes(initialTab) ? initialTab : 'top');
  const debouncedQ = useDebounced(q.trim(), 300);
  const [category, setCategory] = useState('all');
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Sinkronkan URL saat query/tab berubah (dipakai tombol back & berbagi tautan).
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQ) params.set('q', debouncedQ);
    if (debouncedQ && tab !== 'top') params.set('tab', tab);
    const qs = params.toString();
    const target = qs ? `/explore?${qs}` : '/explore';
    router.replace(target, { scroll: false });
  }, [debouncedQ, tab, router]);

  const active = debouncedQ.length > 0;
  const suggest = useApiData<SuggestRes>(active && focused && debouncedQ.length >= 1 ? `/api/search/suggest?q=${encodeURIComponent(debouncedQ)}` : null, [debouncedQ, focused]);
  const trends = useApiData<{ items: Trend[] }>('/api/explore/trends', []);
  const filteredTrends = useApiData<{ items: Trend[] }>(category === 'all' ? null : `/api/explore/trends?category=${category}`, [category]);
  const people = useApiData<{ items: UserSummary[] }>('/api/suggestions/users?limit=14', []);

  const postUrl = useCallback((cursor: string | null) => {
    if (!active || tab === 'people') return null;
    const p = new URLSearchParams({ q: debouncedQ, tab });
    if (cursor) p.set('cursor', cursor);
    return `/api/search/posts?${p.toString()}`;
  }, [active, tab, debouncedQ]);
  const postState = usePaged<PostView>(postUrl, [debouncedQ, tab]);

  const userUrl = useCallback((cursor: string | null) => {
    if (!active || tab !== 'people') return null;
    const p = new URLSearchParams({ q: debouncedQ });
    if (cursor) p.set('cursor', cursor);
    return `/api/search/users?${p.toString()}`;
  }, [active, tab, debouncedQ]);
  const userState = usePaged<UserSummary>(userUrl, [debouncedQ, tab]);

  const trendState = category === 'all' ? trends : filteredTrends;
  const suggestions = useMemo(() => [...(suggest.data?.users ?? []).slice(0, 4).map((u) => ({ key: `<${u.id}`, href: `/u/${u.username}`, icon: 'user' as const, label: u.display_name, sub: `@${u.username}` })), ...(suggest.data?.hashtags ?? []).slice(0, 3).map((h) => ({ key: `#${h.tag}`, href: `/hashtag/${encodeURIComponent(h.tag)}`, icon: 'hash' as const, label: `#${h.tag}`, sub: typeof h.count === 'number' ? `${formatCount(h.count)} post` : '' }))], [suggest.data]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setFocused(false);
    inputRef.current?.blur();
    if (!q.trim()) { setTab('top'); }
  };

  return (
    <div>
      <PageHeader title="Jelajah">
        <form onSubmit={submitSearch} role="search" className="relative -mx-1 px-1 pb-1">
          <span className="relative block">
            <Icon name="search" size={19} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input ref={inputRef} type="search" enterKeyHint="search" aria-label="Cari di Peace" placeholder="Cari orang, topik, atau tagar"
              value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setFocused(true)} onBlur={() => window.setTimeout(() => setFocused(false), 150)}
              className="field !h-11 !rounded-full !border-transparent !bg-surface-container-high !pl-11 !pr-10 focus:!border-primary focus:!bg-surface" />
            {q ? <button type="button" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2" aria-label="Hapus pencarian" onClick={() => { setQ(''); inputRef.current?.focus(); }}><Icon name="x" size={16} /></button> : null}
          </span>
          {focused && active && suggestions.length > 0 ? (
            <div className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-2xl border border-outline-variant/50 bg-surface-container-high shadow-lg">
              {suggestions.map((s) => (
                <Link key={s.key} href={s.href} className="flex items-center gap-3 px-4 py-2.5 hover:bg-on-surface/[0.05]">
                  <Icon name={s.icon} size={17} className="text-on-surface-variant" />
                  <span className="min-w-0 flex-1 truncate text-sm"><span className="font-medium">{s.label}</span>{s.sub ? <span className="text-on-surface-variant"> {s.sub}</span> : null}</span>
                </Link>
              ))}
            </div>
          ) : null}
        </form>
      </PageHeader>

      {active ? (
        <>
          <div className="m3-tablist" role="tablist" aria-label="Jenis hasil">
            {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className="m3-tab" onClick={() => setTab(t)}>
                {TAB_LABEL[t]}
              </button>
            ))}
          </div>
          {tab === 'people' ? (
            <UserResults state={userState} q={debouncedQ} />
          ) : (
            <PostList state={postState} empty={{ icon: 'search', title: `Tidak ada hasil untuk "${debouncedQ}"`, text: 'Coba kata kunci lain, atau periksa ejaanmu.' }} />
          )}
        </>
      ) : (
        <div>
          <section aria-labelledby="trends-head">
            <div className="flex items-center justify-between px-4 pb-1 pt-4">
              <h2 id="trends-head" className="text-[17px] font-semibold">Tren hari ini</h2>
              <span className="text-xs text-on-surface-variant">7 hari terakhir</span>
            </div>
            <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-3">
              {Object.keys(CATEGORY_LABEL).map((c) => (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={category === c ? 'chip chip-active' : 'chip'}>{CATEGORY_LABEL[c]}</button>
              ))}
            </div>
            {trendState.status === 'loading' && !trendState.data ? <div className="px-4 py-2">{[0, 1, 2].map((i) => <div key={i} className="skeleton my-3 h-12 w-full" />)}</div> : null}
            {trendState.status === 'error' ? <ErrorState error={trendState.error} onRetry={trendState.reload} /> : null}
            {trendState.data && trendState.data.items.length === 0 ? (
              <p className="px-4 py-6 text-sm text-on-surface-variant">Belum ada tren {category !== 'all' ? `di kategori ${CATEGORY_LABEL[category]}` : ''} minggu ini. Coba kategori lain atau mulai posting dengan tagar.</p>
            ) : null}
            {trendState.data && trendState.data.items.length > 0 ? (
              <ol className="divide-y divide-outline-variant/30">
                {trendState.data.items.map((t, i) => (
                  <li key={t.tag}>
                    <Link href={`/hashtag/${encodeURIComponent(t.tag)}`} className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-on-surface/[0.03]">
                      <span className="w-5 shrink-0 pt-0.5 text-sm font-medium tabular-nums text-on-surface-variant">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold">#{t.tag}</span>
                        <span className="block text-xs text-on-surface-variant">{formatCount(t.post_count)} post</span>
                      </span>
                      <Icon name="chevron-right" size={18} className="mt-1 text-on-surface-variant" />
                    </Link>
                  </li>
                ))}
              </ol>
            ) : null}
          </section>

          <section aria-labelledby="topics-head" className="mt-2 border-t border-outline-variant/40 pt-4">
            <h2 id="topics-head" className="px-4 text-[17px] font-semibold">Kategori topik</h2>
            <p className="px-4 text-sm text-on-surface-variant">Pilih topik yang ingin kamu intip.</p>
            <div className="mt-3 flex flex-wrap gap-2 px-4">
              {TOPICS.map((t) => (
                <button key={t} type="button" onClick={() => setCategory(t)} className={category === t ? 'chip chip-active' : 'chip'}>{CATEGORY_LABEL[t] ?? t}</button>
              ))}
            </div>
          </section>

          <section aria-labelledby="people-head" className="mt-6 border-t border-outline-variant/40 pt-4">
            <h2 id="people-head" className="px-4 text-[17px] font-semibold">Kenalan dulu</h2>
            <p className="px-4 text-sm text-on-surface-variant">Akun yang mungkin menarik untuk kamu ikuti.</p>
            <div className="mt-1">
              {people.status === 'loading' && !people.data ? <div className="px-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton my-3 h-14 w-full" />)}</div> : null}
              {people.data?.items.map((u) => <UserRow key={u.id} user={u} />)}
              {people.data && people.data.items.length === 0 ? <EmptyState icon="users" title="Belum ada saran akun" text="Cari orang lewat kolom pencarian di atas." /> : null}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function UserResults({ state, q }: { state: ReturnType<typeof usePaged<UserSummary>>; q: string }) {
  const { items, status, error, hasMore, loadingMore, loadMore, reload } = state;
  if (status === 'loading' && items.length === 0) return <div className="px-4">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton my-3 h-14 w-full" />)}</div>;
  if (status === 'error' && items.length === 0) return <ErrorState error={error} onRetry={reload} />;
  if (items.length === 0) return <EmptyState icon="user" title={`Tidak ada akun untuk "${q}"`} text="Coba nama atau username lain." />;
  return (
    <div>
      {items.map((u) => <UserRow key={u.id} user={u} />)}
      {hasMore ? <div className="flex justify-center py-4"><button type="button" className="btn btn-tonal btn-sm" onClick={loadMore} disabled={loadingMore}>{loadingMore ? <Spinner size={14} /> : null} Muat lagi</button></div> : null}
    </div>
  );
}
