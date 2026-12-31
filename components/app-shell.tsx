'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/client/api';
import { useApiData, useInterval } from '@/lib/client/hooks';
import type { SessionInfo, TrendItem, UserSummary } from '@/lib/client/types';
import { cn, formatCount } from '@/lib/utils';
import { Avatar } from './avatar';
import { FollowButton } from './follow-button';
import { Icon, type IconName } from './icon';
import { Spinner } from './ui';
import { useComposer, useSession, useTheme } from './providers';

interface NavItem { href: string; label: string; icon: IconName; badge?: 'notif' | 'dm'; match: (p: string) => boolean }

function useNavItems(): NavItem[] {
  const session = useSession();
  const items: NavItem[] = [
    { href: '/', label: 'Beranda', icon: 'home', match: (p) => p === '/' },
    { href: '/explore', label: 'Jelajah', icon: 'search', match: (p) => p.startsWith('/explore') || p.startsWith('/hashtag') },
    { href: '/notifications', label: 'Notifikasi', icon: 'bell', badge: 'notif', match: (p) => p.startsWith('/notifications') },
    { href: '/messages', label: 'Pesan', icon: 'mail', badge: 'dm', match: (p) => p.startsWith('/messages') },
    { href: '/bookmarks', label: 'Bookmark', icon: 'bookmark', match: (p) => p.startsWith('/bookmarks') },
    { href: '/lists', label: 'Daftar', icon: 'list', match: (p) => p.startsWith('/lists') },
    { href: '/drafts', label: 'Draft', icon: 'drafts', match: (p) => p.startsWith('/drafts') },
  ];
  if (session) items.push({ href: `/u/${session.username}`, label: 'Profil', icon: 'user', match: (p) => p === `/u/${session.username}` });
  items.push({ href: '/settings', label: 'Pengaturan', icon: 'settings', match: (p) => p.startsWith('/settings') });
  if (session && (session.role === 'admin' || session.role === 'moderator')) items.push({ href: '/admin', label: 'Moderasi', icon: 'shield', match: (p) => p.startsWith('/admin') });
  return items;
}

interface Badges { notifications: number; messages: number; requests: number }

function Badge({ n }: { n: number }) {
  if (!n) return null;
  return <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-error px-1 text-[10px] font-bold leading-none text-on-error">{n > 99 ? '99+' : n}</span>;
}

function RailLink({ item, active, badges, compact }: { item: NavItem; active: boolean; badges: Badges | null; compact: boolean }) {
  const n = item.badge === 'notif' ? badges?.notifications ?? 0 : item.badge === 'dm' ? (badges?.messages ?? 0) + (badges?.requests ?? 0) : 0;
  return (
    <Link href={item.href} aria-current={active ? 'page' : undefined} title={item.label}
      className={cn('group flex items-center rounded-full transition-colors', compact ? 'h-12 w-12 justify-center' : 'h-12 gap-4 px-4',
        active ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant hover:bg-on-surface/[0.06] hover:text-on-surface')}>
      <span className="relative flex items-center justify-center"><Icon name={item.icon} size={22} filled={active && (item.icon === 'home' || item.icon === 'bookmark' || item.icon === 'bell')} /><Badge n={n} /></span>
      {!compact ? <span className={cn('text-[15px]', active ? 'font-semibold' : 'font-medium')}>{item.label}</span> : null}
    </Link>
  );
}

function ThemeCycle() {
  const { mode, setMode, resolved } = useTheme();
  const next = mode === 'system' ? 'light' : mode === 'light' ? 'dark' : 'system';
  const label = mode === 'system' ? 'Tema: ikut sistem' : mode === 'light' ? 'Tema: terang' : 'Tema: gelap';
  return (
    <button type="button" className="icon-btn text-on-surface-variant" onClick={() => setMode(next)} title={`${label} (klik untuk ganti)`} aria-label={label}>
      <Icon name={mode === 'system' ? 'palette' : resolved === 'dark' ? 'moon' : 'sun'} size={20} className={mode === 'system' ? 'opacity-70' : ''} />
    </button>
  );
}

function RightRail() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const trends = useApiData<{ items: TrendItem[] }>('/api/explore/trends');
  const suggestions = useApiData<{ items: UserSummary[] }>('/api/suggestions/users?limit=3');
  const session = useSession();
  return (
    <aside className="hidden w-full flex-col gap-4 xl:flex">
      <form onSubmit={(e) => { e.preventDefault(); const t = q.trim(); if (t) router.push(`/explore?q=${encodeURIComponent(t)}`); }} className="sticky top-0 z-10 bg-surface/90 pb-1 pt-3 backdrop-blur" role="search">
        <div className="relative">
          <Icon name="search" size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari di Peace" aria-label="Cari di Peace" className="field !h-12 !rounded-full !bg-surface-container-high !pl-11 !pr-4" />
        </div>
      </form>

      <section className="surface-card overflow-hidden !rounded-[28px] !bg-surface-container-low">
        <h2 className="px-4 pt-4 text-lg font-semibold">Sedang ramai</h2>
        {trends.status === 'loading' ? <div className="flex justify-center py-6"><Spinner /></div> : null}
        <div className="pb-2">
          {(trends.data?.items ?? []).slice(0, 6).map((t, i) => (
            <Link key={t.tag} href={`/hashtag/${encodeURIComponent(t.tag)}`} className="flex items-baseline gap-3 px-4 py-2.5 transition-colors hover:bg-on-surface/[0.04]">
              <span className="w-4 text-xs text-on-surface-variant">{i + 1}</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-on-surface">#{t.tag}</span>
                <span className="block text-xs text-on-surface-variant">{formatCount(t.posts ?? 0)} post</span>
              </span>
            </Link>
          ))}
          {trends.status === 'done' && (trends.data?.items.length ?? 0) === 0 ? <p className="px-4 pb-3 text-sm text-on-surface-variant">Belum ada topik ramai minggu ini.</p> : null}
          <Link href="/explore" className="block px-4 pt-1 text-sm font-medium text-primary hover:underline">Lihat semua tren</Link>
        </div>
      </section>

      {session && (suggestions.data?.items.length ?? 0) > 0 ? (
        <section className="surface-card overflow-hidden !rounded-[28px] !bg-surface-container-low">
          <h2 className="px-4 pt-4 text-lg font-semibold">Kenalan dulu</h2>
          <div className="pb-2 pt-1">
            {suggestions.data!.items.filter((u) => u.username !== session.username).map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-4 py-2.5">
                <Link href={`/u/${u.username}`}><Avatar user={u} size={40} /></Link>
                <Link href={`/u/${u.username}`} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold hover:underline">{u.display_name}</span>
                  <span className="block truncate text-xs text-on-surface-variant">@{u.username}</span>
                </Link>
                <FollowButton username={u.username} initial="none" size="sm" />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <p className="px-2 text-xs leading-relaxed text-on-surface-variant">Peace · Obrolan ringan, ruang yang tenang.<br />Dibangun dengan Material You.</p>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() || '/';
  const session = useSession();
  const composer = useComposer();
  const items = useNavItems();
  const [badges, setBadges] = useState<Badges | null>(null);

  const loadBadges = useCallback(() => {
    api<{ badges: Badges | null }>('/api/auth/session').then((r) => setBadges(r.badges)).catch(() => undefined);
  }, []);
  useEffect(() => { loadBadges(); }, [loadBadges, pathname]);
  useInterval(loadBadges, 20000);
  useEffect(() => {
    const on = () => loadBadges();
    window.addEventListener('peace:badges', on);
    return () => window.removeEventListener('peace:badges', on);
  }, [loadBadges]);

  const mobileItems = items.filter((i) => ['/', '/explore', '/notifications', '/messages'].includes(i.href) || i.label === 'Profil').slice(0, 5);
  const profileHref = session ? `/u/${session.username}` : '/settings';

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[1280px]">
      {/* Rail desktop */}
      <header className="sticky top-0 hidden h-dvh shrink-0 flex-col items-center gap-1 px-2 py-3 md:flex md:w-[76px] xl:w-[268px] xl:items-stretch xl:px-4">
        <Link href="/" className="mb-2 flex h-12 items-center justify-center gap-2.5 rounded-full xl:justify-start xl:px-3" aria-label="Peace — beranda">
          <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-primary text-on-primary">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-5 4v-4H6a2 2 0 0 1-2-2z" />
              <path d="M8 9.5h8M8 13h5" />
            </svg>
          </span>
          <span className="hidden text-[22px] font-semibold tracking-tight xl:inline">Peace</span>
        </Link>
        <nav aria-label="Navigasi utama" className="flex w-full flex-col items-center gap-1 xl:items-stretch">
          {items.map((it) => <RailLink key={it.href} item={it} active={it.match(pathname)} badges={badges} compact={false} />)}
        </nav>
        <div className="mt-3 w-full px-0 xl:px-1">
          <button type="button" className="btn btn-filled hidden h-12 w-full !rounded-full xl:flex" onClick={() => composer.openComposer()}>
            <Icon name="edit" size={18} /> Post
          </button>
          <button type="button" className="btn btn-filled mx-auto flex h-14 w-14 !rounded-[20px] !p-0 xl:hidden" onClick={() => composer.openComposer()} aria-label="Tulis post">
            <Icon name="edit" size={22} />
          </button>
        </div>
        {session ? (
          <div className="mt-auto flex w-full items-center justify-center gap-1 rounded-full p-1 xl:justify-between xl:px-2 xl:hover:bg-on-surface/[0.05]">
            <Link href={profileHref} className="flex min-w-0 items-center gap-2.5 rounded-full p-1">
              <Avatar user={{ username: session.username, display_name: session.display_name, avatar_url: session.avatar_url }} size={36} />
              <span className="hidden min-w-0 xl:block">
                <span className="block truncate text-sm font-semibold">{session.display_name}</span>
                <span className="block truncate text-xs text-on-surface-variant">@{session.username}</span>
              </span>
            </Link>
            <div className="hidden xl:block"><ThemeCycle /></div>
          </div>
        ) : null}
      </header>

      {/* Kolom utama */}
      <main className="min-h-dvh min-w-0 flex-1 border-x border-outline-variant/40 bg-surface pb-24 md:pb-10 xl:pb-10">
        {children}
      </main>

      {/* Rail kanan */}
      <div className="hidden w-[340px] shrink-0 px-5 xl:block">
        <RightRail />
      </div>

      {/* Bottom bar + FAB ponsel */}
      <nav aria-label="Navigasi bawah" className="fixed inset-x-0 bottom-0 z-40 border-t border-outline-variant/40 bg-surface-container/95 backdrop-blur md:hidden">
        <div className="mx-auto flex h-[68px] max-w-lg items-center justify-around px-1">
          {mobileItems.map((it) => {
            const active = it.match(pathname);
            const n = it.badge === 'notif' ? badges?.notifications ?? 0 : it.badge === 'dm' ? (badges?.messages ?? 0) + (badges?.requests ?? 0) : 0;
            return (
              <Link key={it.href} href={it.href} aria-current={active ? 'page' : undefined} aria-label={it.label}
                className={cn('relative flex h-14 min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-2xl px-2 text-[11px] font-medium transition-colors', active ? 'text-primary' : 'text-on-surface-variant')}>
                <span className={cn('relative flex h-8 w-14 items-center justify-center rounded-full', active && 'bg-secondary-container text-on-secondary-container')}>
                  <Icon name={it.icon} size={22} filled={active && (it.icon === 'home' || it.icon === 'bell' || it.icon === 'bookmark')} />
                  <Badge n={n} />
                </span>
                <span className="max-w-full truncate">{it.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      <button type="button" onClick={() => composer.openComposer()} aria-label="Tulis post"
        className="fixed bottom-[88px] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-[20px] bg-primary text-on-primary shadow-lg transition-transform active:scale-95 md:hidden">
        <Icon name="edit" size={24} />
      </button>
    </div>
  );
}

// Header halaman dengan tombol kembali opsional.
export function PageHeader({ title, subtitle, back, actions, children }: {
  title: string; subtitle?: string; back?: string | boolean; actions?: ReactNode; children?: ReactNode;
}) {
  const router = useRouter();
  return (
    <div className="sticky top-0 z-30 bg-surface/85 backdrop-blur-md">
      <div className="flex min-h-[56px] items-center gap-2 px-4 py-2">
        {back ? (
          <button type="button" className="icon-btn -ml-1 shrink-0" aria-label="Kembali"
            onClick={() => { if (typeof back === 'string') router.push(back); else if (window.history.length > 1) router.back(); else router.push('/'); }}>
            <Icon name="arrow-left" size={20} />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold leading-tight">{title}</h1>
          {subtitle ? <p className="truncate text-xs text-on-surface-variant">{subtitle}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}
