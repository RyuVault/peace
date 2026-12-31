'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useApiData, usePaged, useOnClickOutside } from '@/lib/client/hooks';
import type { PostView, ProfileData, ViewerState } from '@/lib/client/types';
import { useComposer, useToast } from '@/components/providers';
import { Avatar } from '@/components/avatar';
import { FollowButton } from '@/components/follow-button';
import { Icon, type IconName } from '@/components/icon';
import { PostList } from '@/components/post-list';
import { InlineMessage, Modal, Spinner } from '@/components/ui';
import { cn, formatCount, fullDate } from '@/lib/utils';

type Tab = 'posts' | 'replies' | 'media' | 'likes';
const TABS: { id: Tab; label: string }[] = [
  { id: 'posts', label: 'Post' }, { id: 'replies', label: 'Balasan' }, { id: 'media', label: 'Media' }, { id: 'likes', label: 'Suka' },
];

export function ProfileClient({ username }: { username: string }) {
  const router = useRouter();
  const toast = useToast();
  const composer = useComposer();
  const [tab, setTab] = useState<Tab>('posts');
  const [busyDm, setBusyDm] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useOnClickOutside(menuRef, () => setMenuOpen(false), menuOpen);

  const q = useApiData<{ profile: ProfileData; viewer_state: ViewerState }>(`/api/users/${encodeURIComponent(username)}`, [username]);
  const reloadProfile = q.reload;
  useEffect(() => { setTab('posts'); setMenuOpen(false); }, [username]);

  // Segarkan data profil saat ada follow/unfollow dari mana pun.
  useEffect(() => {
    const on = () => reloadProfile();
    window.addEventListener('peace:follow-changed', on);
    return () => window.removeEventListener('peace:follow-changed', on);
  }, [reloadProfile]);

  const profile = q.data?.profile;
  const vs = q.data?.viewer_state;
  const canView = Boolean(profile?.can_view_posts);

  const state = usePaged<PostView>((cursor) => {
    if (!profile || !canView) return null;
    const p = new URLSearchParams();
    if (cursor) p.set('cursor', cursor);
    const qs = p.toString();
    return `/api/users/${encodeURIComponent(username)}/${tab}${qs ? `?${qs}` : ''}`;
  }, [username, tab, canView]);

  const openDm = async () => {
    if (busyDm) return;
    setBusyDm(true);
    try {
      const r = await api<{ conversation: { id: string } }>('/api/dm/conversations', { body: { usernames: [username] } });
      router.push(`/messages/${r.conversation.id}`);
    } catch (err) { toast.show(errMessage(err), 'error'); setBusyDm(false); }
  };

  const block = async () => {
    setMenuOpen(false);
    try {
      const r = await api<{ blocked: boolean }>(`/api/users/${encodeURIComponent(username)}/block`, { method: 'POST' });
      toast.show(r.blocked ? `@${username} diblokir.` : `Blokir @${username} dibatalkan.`);
      reloadProfile(); state.reload();
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };

  const unblock = async () => {
    try {
      await api(`/api/users/${encodeURIComponent(username)}/block`, { method: 'DELETE' });
      toast.show(`Blokir @${username} dibatalkan.`);
      reloadProfile(); state.reload();
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };

  const mute = async () => {
    setMenuOpen(false);
    try {
      const r = await api<{ muted: boolean }>(`/api/users/${encodeURIComponent(username)}/mute`, { method: 'POST' });
      toast.show(r.muted ? `@${username} dibisukan.` : `Bisukan @${username} dibatalkan.`);
      reloadProfile();
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };

  const unmute = async () => {
    setMenuOpen(false);
    try {
      await api(`/api/users/${encodeURIComponent(username)}/mute`, { method: 'DELETE' });
      toast.show(`Bisukan @${username} dibatalkan.`);
      reloadProfile();
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };

  const copyLink = async () => {
    setMenuOpen(false);
    try { await navigator.clipboard.writeText(`${window.location.origin}/u/${username}`); toast.show('Tautan profil disalin.'); }
    catch { toast.show('Gagal menyalin tautan.', 'error'); }
  };

  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('spam');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportErr, setReportErr] = useState<string | null>(null);
  const sendReport = async () => {
    if (!profile || reportBusy) return;
    setReportBusy(true); setReportErr(null);
    try {
      await api('/api/reports', { body: { target_type: 'user', target_id: profile.id, reason: reportReason } });
      setReportOpen(false); toast.show('Laporan terkirim. Terima kasih.');
    } catch (err) { setReportErr(errMessage(err)); } finally { setReportBusy(false); }
  };

  if (q.status === 'loading' && !q.data) return <ProfileSkeleton />;
  if (q.status === 'error' || !q.data || !profile || !vs) {
    return (
      <div className="px-6 py-20 text-center">
        <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="user" size={28} /></span>
        <h1 className="text-xl font-semibold">Profil tidak bisa ditampilkan</h1>
        <p className="mt-1 text-sm text-on-surface-variant">{errMessage(q.error) !== 'Terjadi kesalahan.' ? errMessage(q.error) : `@${username} tidak ditemukan.`}</p>
        <Link href="/explore" className="btn btn-tonal btn-sm mt-5">Cari akun lain</Link>
      </div>
    );
  }

  const blockedByThem = vs.blocked && !vs.is_self;
  const isBlockedTab = blockedByThem;

  return (
    <div>
      {/* Header kolom */}
      <div className="sticky top-0 z-30 flex items-center gap-3 bg-surface/85 px-3 py-2 backdrop-blur-md">
        <Link href="/" className="icon-btn" aria-label="Kembali"><Icon name="arrow-left" size={20} /></Link>
        <div className="min-w-0">
          <h1 className="truncate text-[17px] font-semibold leading-tight">{profile.display_name}</h1>
          <p className="truncate text-xs text-on-surface-variant">{formatCount(profile.counts.posts)} post</p>
        </div>
      </div>

      {/* Sampul */}
      <div className="relative h-36 w-full overflow-hidden bg-gradient-to-br from-primary-container via-secondary-container to-tertiary-container sm:h-48">
        {profile.cover_url ? <img src={profile.cover_url} alt="" className="h-full w-full object-cover" /> : null}
      </div>

      <div className="px-4 pb-3">
        <div className="-mt-10 flex items-end justify-between sm:-mt-12">
          <span className="relative rounded-full bg-surface p-1">
            <Avatar user={{ username: profile.username, display_name: profile.display_name, avatar_url: profile.avatar_url }} size={80} />
          </span>
          <div className="flex items-center gap-2 pb-1">
            {vs.is_self ? (
              <Link href="/settings?tab=profile" className="btn btn-outlined btn-sm">Edit profil</Link>
            ) : (
              <>
                <button type="button" className="icon-btn btn-outlined !h-9 !w-9" aria-label={`Kirim pesan ke @${username}`} onClick={() => void openDm()} disabled={busyDm || vs.blocked}>
                  {busyDm ? <Spinner size={15} /> : <Icon name="mail" size={18} />}
                </button>
                <FollowButton username={username} initial={vs.following} size="sm" onChange={(s) => { void reloadProfile(); window.dispatchEvent(new CustomEvent('peace:follow-changed')); void s; }} />
                <div className="relative" ref={menuRef}>
                  <button type="button" className="icon-btn btn-outlined !h-9 !w-9" aria-label="Opsi lainnya" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}><Icon name="more" size={18} /></button>
                  {menuOpen ? (
                    <div role="menu" className="absolute right-0 top-11 z-40 w-52 overflow-hidden rounded-2xl border border-outline-variant/40 bg-surface-container-high py-1.5 shadow-xl animate-pop">
                      <MenuItem icon="link" label="Salin tautan profil" onClick={() => void copyLink()} />
                      {vs.muted ? <MenuItem icon="bell" label="Batal bisukan" onClick={() => void unmute()} /> : <MenuItem icon="bell-off" label={`Bisukan @${username}`} onClick={() => void mute()} />}
                      {vs.blocked ? <MenuItem icon="slash" label="Buka blokir" onClick={() => void block()} /> : <MenuItem icon="slash" label={`Blokir @${username}`} onClick={() => void block()} danger />}
                      <MenuItem icon="flag" label="Laporkan" danger onClick={() => { setMenuOpen(false); setReportOpen(true); }} />
                    </div>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mt-3">
          <h2 className="text-xl font-bold leading-tight">{profile.display_name}</h2>
          <p className="text-sm text-on-surface-variant">@{profile.username}</p>
        </div>
        {profile.bio ? <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed">{profile.bio}</p> : null}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-on-surface-variant">
          {profile.location ? <span className="inline-flex items-center gap-1"><Icon name="map-pin" size={15} /> {profile.location}</span> : null}
          {profile.website ? <a href={/^https?:\/\//i.test(profile.website) ? profile.website : `https://${profile.website}`} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-center gap-1 truncate text-primary hover:underline"><Icon name="link" size={15} /> <span className="truncate">{profile.website.replace(/^https?:\/\//i, '')}</span></a> : null}
          <span className="inline-flex items-center gap-1"><Icon name="calendar" size={15} /> Bergabung {fullDate(profile.joined_at)}</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-5 text-sm">
          <Link href={`/u/${profile.username}/following`} className="hover:underline"><span className="font-semibold text-on-surface">{formatCount(profile.counts.following)}</span> <span className="text-on-surface-variant">Mengikuti</span></Link>
          <Link href={`/u/${profile.username}/followers`} className="hover:underline"><span className="font-semibold text-on-surface">{formatCount(profile.counts.followers)}</span> <span className="text-on-surface-variant">Pengikut</span></Link>
        </div>
        {vs.follows_you && !vs.is_self && !vs.blocked ? <p className="mt-2 inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-1 text-xs text-on-surface-variant"><Icon name="user-check" size={13} /> Mengikuti kamu</p> : null}
        {vs.muted && !vs.is_self ? <p className="mt-2 text-xs text-on-surface-variant">Kamu membisukan akun ini.</p> : null}
      </div>

      {isBlockedTab ? (
        <div className="border-t border-outline-variant/40 px-6 py-14 text-center">
          <h3 className="text-lg font-semibold">Kamu memblokir @{username}</h3>
          <p className="mx-auto mt-1 max-w-sm text-sm text-on-surface-variant">Post dan aktivitas akun ini tidak ditampilkan. Buka blokir kalau kamu berubah pikiran.</p>
          <button type="button" className="btn btn-filled btn-sm mt-5" onClick={() => void unblock()}>Buka blokir</button>
        </div>
      ) : (
        <>
          <div className="m3-tablist border-t border-outline-variant/40" role="tablist" aria-label="Bagian profil">
            {TABS.map((t) => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className="m3-tab" onClick={() => setTab(t.id)}>{t.label}</button>)}
          </div>
          {!canView ? (
            <div className="px-6 py-14 text-center">
              <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="lock" size={24} /></span>
              <h3 className="text-lg font-semibold">Akun ini terkunci</h3>
              <p className="mx-auto mt-1 max-w-xs text-sm text-on-surface-variant">Ikuti @{username} dan tunggu permintaanmu diterima untuk melihat post-nya.</p>
            </div>
          ) : (
            <PostList state={state} onReply={(p) => composer.openComposer({ replyTo: p })} empty={emptyFor(tab, vs.is_self, username)} />
          )}
        </>
      )}

      <Modal open={reportOpen} onClose={() => setReportOpen(false)} title={`Laporkan @${username}`} size="sm">
        <div className="flex flex-col gap-3">
          {reportErr ? <InlineMessage tone="error">{reportErr}</InlineMessage> : null}
          <label className="field-label" htmlFor="rep-reason">Alasan</label>
          <select id="rep-reason" className="field" value={reportReason} onChange={(e) => setReportReason(e.target.value)}>
            <option value="spam">Spam atau penipuan</option>
            <option value="harassment">Pelecehan atau perundungan</option>
            <option value="hate">Ujaran kebencian</option>
            <option value="impersonation">Penyamaran</option>
            <option value="other">Lainnya</option>
          </select>
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" className="btn btn-text btn-sm" onClick={() => setReportOpen(false)}>Batal</button>
            <button type="button" className="btn btn-filled btn-sm" disabled={reportBusy} onClick={() => void sendReport()}>{reportBusy ? <Spinner size={14} /> : null} Kirim laporan</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function emptyFor(tab: Tab, isSelf: boolean, username: string) {
  if (tab === 'likes') return { icon: 'heart' as IconName, title: isSelf ? 'Belum ada post yang kamu sukai' : `@${username} belum menyukai apa pun` };
  if (tab === 'media') return { icon: 'image' as IconName, title: 'Belum ada media', text: isSelf ? 'Foto dan video yang kamu unggah bakal tampil di sini.' : undefined };
  if (tab === 'replies') return { icon: 'reply' as IconName, title: 'Belum ada balasan' };
  return { icon: 'message' as IconName, title: isSelf ? 'Kamu belum posting apa-apa' : `@${username} belum posting apa-apa`, text: isSelf ? 'Post pertamamu bakal muncul di sini.' : undefined };
}

function MenuItem({ icon, label, onClick, danger }: { icon: IconName; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button type="button" role="menuitem" onClick={onClick} className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-on-surface/[0.06]', danger ? 'text-error' : 'text-on-surface')}>
      <Icon name={icon} size={17} /> {label}
    </button>
  );
}

function ProfileSkeleton() {
  return (
    <div>
      <div className="flex items-center gap-3 px-3 py-2"><div className="skeleton h-9 w-9 rounded-full" /><div className="skeleton h-4 w-32" /></div>
      <div className="h-36 w-full bg-surface-container-high sm:h-48" />
      <div className="px-4">
        <div className="-mt-10 flex items-end justify-between"><div className="skeleton h-[88px] w-[88px] rounded-full" /><div className="skeleton mr-1 h-8 w-24 rounded-full" /></div>
        <div className="skeleton mt-4 h-5 w-36" /><div className="skeleton mt-2 h-3 w-24" /><div className="skeleton mt-3 h-4 w-full" /><div className="skeleton mt-1.5 h-4 w-2/3" />
        <div className="skeleton mt-4 h-4 w-48" />
      </div>
    </div>
  );
}
