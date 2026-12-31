'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { memo, useEffect, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import type { MediaView, PostView } from '@/lib/client/types';
import { cn, formatCount, timeAgo } from '@/lib/utils';
import { Avatar } from './avatar';
import { Icon, type IconName } from './icon';
import { PostText } from './post-text';
import { Modal } from './ui';
import { useComposer, useSession, useToast } from './providers';

export interface PostCardProps {
  post: PostView;
  onUpdate?: (post: PostView) => void;
  onRemove?: (id: string) => void;
  onReply?: (post: PostView) => void;
  detail?: boolean;
  hideActions?: boolean;
  className?: string;
}

function ActionButton({ icon, label, count, active, activeColor, onClick, title, filled }: {
  icon: IconName; label: string; count?: number; active?: boolean; activeColor?: string; onClick: (e: React.MouseEvent) => void; title?: string; filled?: boolean;
}) {
  return (
    <button type="button" aria-label={label} title={title ?? label} aria-pressed={active ? true : undefined} onClick={onClick}
      className={cn('post-action group', active ? activeColor ?? 'text-primary' : 'text-on-surface-variant hover:text-primary')}>
      <span className={cn('flex h-8 w-8 items-center justify-center rounded-full transition-colors group-hover:bg-primary/10', active && 'post-pop')}>
        <Icon name={icon} size={18} filled={Boolean(active && filled)} />
      </span>
      {typeof count === 'number' ? <span className="min-w-[1ch] text-xs tabular-nums">{count > 0 ? formatCount(count) : ''}</span> : null}
    </button>
  );
}

function MediaGrid({ media, onOpen }: { media: MediaView[]; onOpen: (m: MediaView) => void }) {
  if (!media.length) return null;
  const n = media.length;
  return (
    <div className={cn('mt-2 overflow-hidden rounded-2xl border border-outline-variant/50',
      n === 1 ? 'grid grid-cols-1' : n === 3 ? 'grid grid-cols-2 grid-rows-2 gap-0.5' : 'grid grid-cols-2 gap-0.5')}>
      {media.map((m, i) => {
        const span = n === 3 && i === 0 ? 'row-span-2' : '';
        if (m.kind === 'video') {
          return (
            <div key={m.id} className={cn('relative bg-black', n === 1 ? 'aspect-video' : 'aspect-video', span)}>
              {m.url ? (
                // eslint-disable-next-line jsx-a11y/media-has-caption
                <video src={m.url} poster={m.thumb_url ?? undefined} controls playsInline preload="metadata" className="h-full w-full object-contain" onClick={(e) => e.stopPropagation()} />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs text-white/80">Video sedang diproses…</div>
              )}
            </div>
          );
        }
        const src = m.url ?? m.thumb_url;
        if (!src) return <div key={m.id} className={cn('flex aspect-square items-center justify-center bg-surface-container-high text-xs text-on-surface-variant', span)}>Media tidak tersedia</div>;
        return (
          <button key={m.id} type="button" onClick={(e) => { e.stopPropagation(); onOpen(m); }} aria-label="Lihat gambar"
            className={cn('relative block overflow-hidden bg-surface-container-high', n === 1 ? 'max-h-[540px]' : 'aspect-square', span)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt={m.alt_text ?? ''} loading="lazy" className={cn('h-full w-full object-cover transition-transform duration-300 hover:scale-[1.015]', n === 1 && 'max-h-[540px]')} />
          </button>
        );
      })}
    </div>
  );
}

function PollBlock({ post, onUpdate }: { post: PostView; onUpdate?: (p: PostView) => void }) {
  const toast = useToast();
  const poll = post.poll;
  const [busy, setBusy] = useState<string | null>(null);
  if (!poll) return null;
  const showResults = poll.viewer_vote !== null || poll.is_ended;
  const vote = async (optionId: string) => {
    if (busy) return;
    setBusy(optionId);
    try {
      const res = await api<{ poll: NonNullable<PostView['poll']> }>(`/api/posts/${post.id}/vote`, { body: { option_id: optionId } });
      onUpdate?.({ ...post, poll: res.poll });
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusy(null); }
  };
  const ends = new Date(poll.ends_at);
  const remaining = ends.getTime() - Date.now();
  const label = poll.is_ended ? 'Selesai' : remaining < 3600_000 ? `${Math.max(1, Math.round(remaining / 60000))} menit lagi` : timeAgo(ends.toISOString());
  return (
    <div className="mt-2 flex flex-col gap-1.5" onClick={(e) => e.stopPropagation()}>
      {poll.options.map((o) => {
        const mine = poll.viewer_vote === o.id;
        const leading = showResults && o.percent === Math.max(...poll.options.map((x) => x.percent)) && o.votes > 0;
        return showResults ? (
          <div key={o.id} className="relative overflow-hidden rounded-xl border border-outline-variant">
            <div className={cn('absolute inset-y-0 left-0 rounded-xl', mine ? 'bg-primary/25' : 'bg-surface-container-highest/80')} style={{ width: `${Math.max(2, o.percent)}%` }} />
            <div className="relative flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className={cn('flex min-w-0 items-center gap-1.5', leading && 'font-semibold')}>
                {mine ? <Icon name="check" size={14} className="text-primary" /> : null}
                <span className="truncate">{o.label}</span>
              </span>
              <span className="text-xs tabular-nums text-on-surface-variant">{Math.round(o.percent)}%</span>
            </div>
          </div>
        ) : (
          <button key={o.id} type="button" disabled={Boolean(busy)} onClick={() => void vote(o.id)}
            className="flex items-center justify-between rounded-xl border border-outline-variant px-3 py-2 text-left text-sm transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-60">
            <span className="truncate">{o.label}</span>
            {busy === o.id ? <span className="text-xs text-on-surface-variant">…</span> : null}
          </button>
        );
      })}
      <p className="text-xs text-on-surface-variant">{formatCount(poll.total_votes)} suara · {label}</p>
    </div>
  );
}

function PostCardInner({ post, onUpdate, onRemove, onReply, detail = false, hideActions = false, className }: PostCardProps) {
  const router = useRouter();
  const session = useSession();
  const toast = useToast();
  const composer = useComposer();
  const [p, setP] = useState(post);
  const [menu, setMenu] = useState(false);
  const [lightbox, setLightbox] = useState<MediaView | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setP(post); }, [post]);
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menu]);

  const update = (next: PostView) => { setP(next); onUpdate?.(next); };
  const isSelf = session?.username === p.author.username;
  const canEdit = isSelf && Date.now() - new Date(p.created_at).getTime() < 3_600_000 && p.edit_count < 5 && !p.quoted_post;

  const toggleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !p.viewer_state.liked;
    const prev = p;
    update({ ...p, viewer_state: { ...p.viewer_state, liked: next }, metrics: { ...p.metrics, like_count: Math.max(0, p.metrics.like_count + (next ? 1 : -1)) } });
    try {
      const res = await api<{ liked: boolean; like_count: number }>(`/api/posts/${p.id}/like`, { method: next ? 'POST' : 'DELETE' });
      update({ ...prev, viewer_state: { ...prev.viewer_state, liked: res.liked }, metrics: { ...prev.metrics, like_count: res.like_count } });
    } catch (err) { setP(prev); toast.show(errMessage(err), 'error'); }
  };
  const toggleRepost = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !p.viewer_state.reposted;
    try {
      const res = await api<{ reposted: boolean; repost_count: number }>(`/api/posts/${p.id}/repost`, { method: next ? 'POST' : 'DELETE' });
      update({ ...p, viewer_state: { ...p.viewer_state, reposted: res.reposted }, metrics: { ...p.metrics, repost_count: res.repost_count } });
      toast.show(res.reposted ? 'Kamu me-repost ini' : 'Repost dibatalkan');
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };
  const toggleBookmark = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !p.viewer_state.bookmarked;
    try {
      const res = await api<{ bookmarked: boolean }>(`/api/posts/${p.id}/bookmark`, { method: next ? 'POST' : 'DELETE' });
      update({ ...p, viewer_state: { ...p.viewer_state, bookmarked: res.bookmarked } });
      toast.show(res.bookmarked ? 'Disimpan ke bookmark' : 'Dihapus dari bookmark');
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };
  const share = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/post/${p.id}`;
    try {
      if (navigator.share && window.matchMedia('(pointer: coarse)').matches) await navigator.share({ url, text: p.body.slice(0, 100) });
      else { await navigator.clipboard.writeText(url); toast.show('Tautan disalin'); }
    } catch { /* pengguna menutup lembar bagikan */ }
    setMenu(false);
  };
  const reply = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onReply) onReply(p);
    else composer.openComposer({ replyTo: p, onDone: (created) => { if (created) { const next = { ...p, metrics: { ...p.metrics, reply_count: p.metrics.reply_count + 1 } }; update(next); } } });
  };
  const quote = (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenu(false);
    composer.openComposer({ quoted: p, onDone: (created) => { if (created) update({ ...p, metrics: { ...p.metrics, quote_count: p.metrics.quote_count + 1 } }); } });
  };
  const doDelete = async () => {
    setBusy(true);
    try {
      await api(`/api/posts/${p.id}`, { method: 'DELETE' });
      toast.show('Post dihapus');
      setConfirmDelete(false);
      if (onRemove) onRemove(p.id); else router.back();
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusy(false); }
  };
  const pin = async () => {
    setMenu(false);
    try {
      if (p.is_pinned) await api(`/api/posts/${p.id}/pin`, { method: 'DELETE' });
      else await api(`/api/posts/${p.id}/pin`, { method: 'POST' });
      update({ ...p, is_pinned: !p.is_pinned });
      toast.show(p.is_pinned ? 'Pin dilepas' : 'Disematkan ke profil');
    } catch (err) { toast.show(errMessage(err), 'error'); }
  };
  const mute = async () => {
    setMenu(false);
    try { await api(`/api/users/${p.author.username}/mute`, { body: { duration_minutes: null, mute_notifications: true } }); toast.show(`@${p.author.username} dibisukan`); } catch (err) { toast.show(errMessage(err), 'error'); }
  };
  const block = async () => {
    setMenu(false);
    try { await api(`/api/users/${p.author.username}/block`, { method: 'POST' }); toast.show(`@${p.author.username} diblokir`); if (onRemove) onRemove(p.id); else router.refresh(); } catch (err) { toast.show(errMessage(err), 'error'); }
  };
  const copyLink = async () => {
    setMenu(false);
    try { await navigator.clipboard.writeText(`${window.location.origin}/post/${p.id}`); toast.show('Tautan disalin'); } catch { toast.show('Gagal menyalin tautan', 'error'); }
  };
  const openDetail = (e: React.MouseEvent) => {
    if (detail) return;
    if (window.getSelection()?.toString()) return;
    const el = e.target as HTMLElement;
    if (el.closest('a,button,video,input,select')) return;
    router.push(`/post/${p.id}`);
  };

  const menuItems: { label: string; icon: IconName; onClick: () => void; danger?: boolean }[] = [];
  if (isSelf) {
    if (canEdit) menuItems.push({ label: 'Edit post', icon: 'edit', onClick: () => { setMenu(false); composer.openComposer({ edit: p, onDone: (np) => { if (np) update({ ...p, ...np }); } }); } });
    menuItems.push({ label: p.is_pinned ? 'Lepas pin' : 'Sematkan ke profil', icon: 'pin', onClick: () => void pin() });
    menuItems.push({ label: 'Hapus post', icon: 'trash', danger: true, onClick: () => { setMenu(false); setConfirmDelete(true); } });
  } else {
    menuItems.push({ label: `Bisukan @${p.author.username}`, icon: 'eye', onClick: () => void mute() });
    menuItems.push({ label: `Blokir @${p.author.username}`, icon: 'lock', danger: true, onClick: () => void block() });
  }
  menuItems.push({ label: 'Salin tautan', icon: 'link', onClick: () => void copyLink() });

  return (
    <article id={`post-${p.id}`} onClick={openDetail}
      className={cn('relative px-4 py-3 transition-colors', !detail && 'cursor-pointer hover:bg-on-surface/[0.035]', className)} aria-label={`Post oleh @${p.author.username}`}>
      {p.reposter ? (
        <div className="mb-1 flex items-center gap-2 pl-11 text-xs font-medium text-on-surface-variant">
          <Icon name="repost" size={14} /> Diposting ulang oleh {p.reposter.username === session?.username ? 'kamu' : `@${p.reposter.username}`}
        </div>
      ) : null}
      {p.is_pinned ? (
        <div className="mb-1 flex items-center gap-2 pl-11 text-xs font-medium text-on-surface-variant"><Icon name="pin" size={14} /> Disematkan</div>
      ) : null}
      <div className="flex gap-3">
        <Avatar user={p.author} size={40} link={!detail} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-sm">
            <Link href={`/u/${p.author.username}`} onClick={(e) => e.stopPropagation()} className="truncate font-semibold text-on-surface hover:underline">{p.author.display_name}</Link>
            {p.author.is_protected ? <Icon name="lock" size={13} className="shrink-0 text-on-surface-variant" /> : null}
            <Link href={`/u/${p.author.username}`} onClick={(e) => e.stopPropagation()} className="truncate text-on-surface-variant hover:underline">@{p.author.username}</Link>
            <span className="text-on-surface-variant">·</span>
            <Link href={`/post/${p.id}`} onClick={(e) => e.stopPropagation()} className="shrink-0 text-on-surface-variant hover:underline" title={new Date(p.created_at).toLocaleString('id-ID')}>
              <time dateTime={p.created_at}>{timeAgo(p.created_at)}</time>
            </Link>
            {p.edited_at ? <span className="shrink-0 text-xs text-on-surface-variant">· diedit</span> : null}
            <div className="relative ml-auto" ref={menuRef}>
              <button type="button" className="icon-btn h-8 w-8 text-on-surface-variant" aria-label="Opsi post" aria-haspopup="menu" aria-expanded={menu}
                onClick={(e) => { e.stopPropagation(); setMenu((v) => !v); }}><Icon name="more" size={18} /></button>
              {menu ? (
                <div role="menu" onClick={(e) => e.stopPropagation()} className="animate-fade-up absolute right-0 top-9 z-30 w-56 overflow-hidden rounded-2xl bg-surface-container-high py-1.5 shadow-xl ring-1 ring-outline-variant/40">
                  {menuItems.map((it) => (
                    <button key={it.label} type="button" role="menuitem" onClick={it.onClick}
                      className={cn('flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm hover:bg-on-surface/[0.06]', it.danger ? 'text-error' : 'text-on-surface')}>
                      <Icon name={it.icon} size={18} /> {it.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {p.body ? <PostText text={p.body} className="mt-0.5" /> : null}
          <MediaGrid media={p.media} onOpen={setLightbox} />
          <PollBlock post={p} onUpdate={update} />

          {p.quoted_post ? (
            <Link href={`/post/${p.quoted_post.id}`} onClick={(e) => e.stopPropagation()}
              className="mt-2 block rounded-2xl border border-outline-variant p-3 transition-colors hover:bg-on-surface/[0.04]">
              <div className="flex items-center gap-1.5 text-sm">
                <Avatar user={p.quoted_post.author} size={20} />
                <span className="truncate font-semibold">{p.quoted_post.author.display_name}</span>
                <span className="truncate text-on-surface-variant">@{p.quoted_post.author.username}</span>
                <span className="text-on-surface-variant">·</span>
                <span className="shrink-0 text-on-surface-variant">{timeAgo(p.quoted_post.created_at)}</span>
              </div>
              {p.quoted_post.body ? <PostText text={p.quoted_post.body} className="mt-1 text-sm" /> : null}
              {p.quoted_post.media.length ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.quoted_post.media[0].thumb_url ?? p.quoted_post.media[0].url ?? undefined} alt="" className="mt-2 max-h-64 w-full rounded-xl object-cover" loading="lazy" />
              ) : null}
            </Link>
          ) : null}

          {!hideActions ? (
            <div className={cn('mt-2 flex items-center justify-between pr-2', detail && 'mt-3 border-t border-outline-variant/50 pt-1.5')} onClick={(e) => e.stopPropagation()}>
              <ActionButton icon="reply" label="Balas" count={p.metrics.reply_count} onClick={reply} />
              <ActionButton icon="repost" label="Repost" count={p.metrics.repost_count} active={p.viewer_state.reposted} activeColor="text-primary" onClick={toggleRepost} title={isSelf ? 'Tidak bisa me-repost post sendiri' : undefined} />
              <ActionButton icon="heart" label="Suka" count={p.metrics.like_count} active={p.viewer_state.liked} activeColor="text-error" filled onClick={toggleLike} />
              <ActionButton icon="bookmark" label="Simpan" active={p.viewer_state.bookmarked} activeColor="text-primary" filled onClick={toggleBookmark} />
              <ActionButton icon="share" label="Bagikan" onClick={share} />
            </div>
          ) : null}
        </div>
      </div>

      {detail ? (
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-outline-variant/50 pt-3 text-xs text-on-surface-variant">
          <span><strong className="text-on-surface">{formatCount(p.metrics.view_count)}</strong> Tayangan</span>
          {p.metrics.bookmark_count > 0 ? <span><strong className="text-on-surface">{formatCount(p.metrics.bookmark_count)}</strong> Simpan</span> : null}
          <span>{new Date(p.created_at).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })}</span>
        </div>
      ) : null}

      <Modal open={Boolean(lightbox)} onClose={() => setLightbox(null)} title={lightbox?.alt_text || 'Gambar'} size="lg">
        {lightbox?.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={lightbox.url} alt={lightbox.alt_text ?? ''} className="max-h-[75dvh] w-full rounded-2xl object-contain" />
        ) : null}
      </Modal>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title="Hapus post?" size="sm"
        footer={<>
          <button type="button" className="btn btn-text" onClick={() => setConfirmDelete(false)} disabled={busy}>Batal</button>
          <button type="button" className="btn btn-danger" onClick={() => void doDelete()} disabled={busy}>Hapus</button>
        </>}>
        <p className="text-sm text-on-surface-variant">Post akan dihapus dari profil dan timeline. Balasan orang lain tetap tersimpan.</p>
      </Modal>
    </article>
  );
}

export const PostCard = memo(PostCardInner);
