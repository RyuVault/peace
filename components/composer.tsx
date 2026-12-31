'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { uploadImage } from '@/lib/client/upload';
import type { PostView } from '@/lib/client/types';
import { cn } from '@/lib/utils';
import { Icon } from './icon';
import { AutoTextarea, InlineMessage, Spinner } from './ui';
import { useToast } from './providers';

const MAX_BODY = 280;
const MAX_IMAGES = 4;

export interface DraftItem { body: string; media: { id: string; url: string | null }[]; poll: null | { options: string[]; duration_minutes: number } }
export interface ComposerProps {
  replyTo?: PostView | null;
  quoted?: PostView | null;
  editPost?: PostView | null;
  draft?: { id: string; items: unknown } | null;
  onClose?: () => void;
  onDone?: (post: PostView | null) => void;
  autoFocus?: boolean;
}

function parseDraftItems(items: unknown): DraftItem[] {
  if (!Array.isArray(items)) return [];
  const out: DraftItem[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== 'object') continue;
    const it = raw as { body?: unknown; media_ids?: unknown; poll?: unknown };
    const body = typeof it.body === 'string' ? it.body : '';
    const media = Array.isArray(it.media_ids) ? it.media_ids.filter((x): x is string => typeof x === 'string').map((id) => ({ id, url: null })) : [];
    let poll: DraftItem['poll'] = null;
    if (it.poll && typeof it.poll === 'object') {
      const p = it.poll as { options?: unknown; duration_minutes?: unknown };
      if (Array.isArray(p.options)) poll = { options: p.options.filter((o): o is string => typeof o === 'string'), duration_minutes: typeof p.duration_minutes === 'number' ? p.duration_minutes : 1440 };
    }
    out.push({ body, media, poll });
  }
  return out.length ? out : [{ body: '', media: [], poll: null }];
}

interface Attachment { id: string; url: string | null; uploading?: boolean; failed?: boolean; name?: string }

const POLL_DURATIONS: { value: number; label: string }[] = [
  { value: 60, label: '1 jam' }, { value: 360, label: '6 jam' }, { value: 1440, label: '1 hari' }, { value: 4320, label: '3 hari' }, { value: 10080, label: '7 hari' },
];

export function Composer({ replyTo, quoted, editPost, draft, onClose, onDone, autoFocus }: ComposerProps) {
  const toast = useToast();
  const editMode = Boolean(editPost);
  const [items, setItems] = useState<{ body: string; media: Attachment[]; poll: null | { options: string[]; duration: number }; uploading: number }[]>(() => {
    if (editPost) return [{ body: editPost.body, media: [], poll: null, uploading: 0 }];
    if (draft) {
      return parseDraftItems(draft.items).map((d) => ({ body: d.body, media: d.media.map((m) => ({ id: m.id, url: m.url })), poll: d.poll ? { options: d.poll.options.length >= 2 ? d.poll.options : [...d.poll.options, '', ''].slice(0, 4), duration: d.poll.duration_minutes } : null, uploading: 0 }));
    }
    return [{ body: '', media: [], poll: null, uploading: 0 }];
  });
  const [replyScope, setReplyScope] = useState<'anyone' | 'following' | 'mentioned'>(replyTo?.reply_scope ?? 'anyone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputs = useRef<(HTMLInputElement | null)[]>([]);

  const anyUploading = items.some((it) => it.uploading > 0);
  const totalChars = items.reduce((n, it) => n + it.body.length, 0);
  const threadMode = !editMode && !replyTo && !quoted && items.length > 1;
  const maxTotal = MAX_BODY;
  const over = items.some((it) => it.body.length > MAX_BODY);
  const canSubmit = !busy && !anyUploading && items.some((it) => it.body.trim().length > 0 || it.media.length > 0 || (it.poll && it.poll.options.filter((o) => o.trim()).length >= 2)) && !over;

  const patchItem = useCallback((idx: number, patch: Partial<{ body: string; media: Attachment[]; poll: null | { options: string[]; duration: number }; uploading: number }>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  }, []);

  const addFiles = useCallback(async (idx: number, files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (!list.length) return;
    setError(null);
    const current = items[idx]?.media.length ?? 0;
    const room = MAX_IMAGES - current;
    if (room <= 0) { setError(`Maksimal ${MAX_IMAGES} gambar per post.`); return; }
    const chosen = list.slice(0, room);
    const placeholders: Attachment[] = chosen.map((f) => ({ id: `tmp-${Math.random().toString(36).slice(2)}`, url: null, uploading: true, name: f.name }));
    patchItem(idx, { media: [...(items[idx]?.media ?? []), ...placeholders], uploading: (items[idx]?.uploading ?? 0) + chosen.length });
    for (let i = 0; i < chosen.length; i++) {
      const file = chosen[i];
      try {
        const media = await uploadImage(file);
        setItems((prev) => prev.map((it, j) => {
          if (j !== idx) return it;
          const media2 = it.media.map((m) => (m.id === placeholders[i].id ? { id: media.id, url: media.url } : m));
          return { ...it, media: media2, uploading: Math.max(0, it.uploading - 1) };
        }));
      } catch (err) {
        setItems((prev) => prev.map((it, j) => (j !== idx ? it : { ...it, uploading: Math.max(0, it.uploading - 1), media: it.media.map((m) => (m.id === placeholders[i].id ? { ...m, failed: true, uploading: false } : m)) })));
        setError(errMessage(err));
      }
    }
  }, [items, patchItem]);

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true); setError(null);
    try {
      if (editMode && editPost) {
        const post = await api<PostView>(`/api/posts/${editPost.id}`, { method: 'PATCH', body: { body: items[0].body } });
        toast.show('Post diperbarui');
        onDone?.(post);
        return;
      }
      const payloadItems = items
        .filter((it) => it.body.trim().length > 0 || it.media.length > 0 || it.poll)
        .map((it, idx) => {
          const out: Record<string, unknown> = { body: it.body.trim(), reply_scope: replyScope };
          if (it.media.length) out.media_ids = it.media.filter((m) => !m.failed && !m.uploading).map((m) => m.id);
          if (idx === 0 && it.poll) {
            const opts = it.poll.options.map((o) => o.trim()).filter(Boolean);
            if (opts.length >= 2) out.poll = { options: opts, duration_minutes: it.poll.duration };
          }
          if (idx === 0 && quoted && !replyTo) out.quoted_post_id = quoted.id;
          return out;
        });
      if (!payloadItems.length) return;
      if (replyTo) payloadItems[0].in_reply_to_post_id = replyTo.id;
      const res = await api<{ items?: PostView[]; post?: PostView } & Partial<PostView>>('/api/posts', { body: { items: payloadItems } });
      const created = (res.items?.[0] ?? res.post ?? (res as unknown as PostView)) || null;
      if (draft) await api(`/api/drafts/${draft.id}`, { method: 'DELETE' }).catch(() => undefined);
      toast.show(payloadItems.length > 1 ? 'Utas dikirim' : replyTo ? 'Balasan terkirim' : 'Post dikirim');
      onDone?.(created);
    } catch (err) {
      setError(errMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const saveDraft = async () => {
    if (busy || anyUploading) return;
    setBusy(true); setError(null);
    try {
      const payloadItems = items.map((it) => ({
        body: it.body, ...(it.media.length ? { media_ids: it.media.filter((m) => !m.failed && !m.uploading).map((m) => m.id) } : {}),
        ...(it.poll ? { poll: { options: it.poll.options.map((o) => o.trim()).filter(Boolean), duration_minutes: it.poll.duration } } : {}),
      }));
      if (draft) await api(`/api/drafts/${draft.id}`, { method: 'PATCH', body: { items: payloadItems } });
      else await api('/api/drafts', { body: { items: payloadItems, reply_to_post_id: replyTo?.id ?? null, quoted_post_id: quoted?.id ?? null } });
      toast.show('Draft disimpan');
      onClose?.();
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const counterPct = Math.min(100, (totalChars / maxTotal) * 100);
  const remaining = maxTotal - totalChars;

  return (
    <div className="flex flex-col gap-3">
      {editMode ? <InlineMessage tone="info">Edit hanya bisa dilakukan dalam 1 jam pertama dan maksimal 5 kali.</InlineMessage> : null}
      {replyTo ? (
        <div className="flex items-start gap-2 rounded-2xl bg-surface-container px-3 py-2 text-xs text-on-surface-variant">
          <Icon name="reply" size={14} className="mt-0.5" />
          <span className="min-w-0 flex-1">Membalas <strong className="text-on-surface">@{replyTo.author.username}</strong>: “{replyTo.body.slice(0, 90)}{replyTo.body.length > 90 ? '…' : ''}”</span>
        </div>
      ) : null}
      {quoted ? (
        <div className="rounded-2xl border border-outline-variant px-3 py-2 text-xs text-on-surface-variant">
          Mengutip <strong className="text-on-surface">@{quoted.author.username}</strong>: “{quoted.body.slice(0, 110)}{quoted.body.length > 110 ? '…' : ''}”
        </div>
      ) : null}

      {items.map((it, idx) => (
        <div key={idx} className="flex flex-col gap-2">
          {idx > 0 ? <div className="h-px bg-outline-variant/50" /> : null}
          <div className="flex gap-3">
            {idx > 0 ? <span className="mt-1 hidden w-8 shrink-0 items-center justify-center text-outline sm:flex"><Icon name="plus" size={16} /></span> : null}
            <AutoTextarea
              aria-label={idx === 0 ? (replyTo ? 'Tulis balasan' : 'Tulis post') : `Bagian utas ${idx + 1}`}
              placeholder={idx === 0 ? (replyTo ? 'Tulis balasanmu…' : 'Apa yang sedang terjadi?') : 'Lanjutkan utas…'}
              value={it.body}
              autoFocus={autoFocus && idx === 0}
              onChange={(e) => patchItem(idx, { body: e.target.value })}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && canSubmit) void submit(); }}
              maxLength={MAX_BODY + 40}
              className="field !rounded-2xl !bg-surface-container border-b-0 text-base"
            />
          </div>

          {it.media.length > 0 ? (
            <div className={cn('grid gap-1.5', it.media.length === 1 ? 'grid-cols-1' : 'grid-cols-2')}>
              {it.media.map((m) => (
                <div key={m.id} className="relative overflow-hidden rounded-2xl bg-surface-container-highest">
                  {m.url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.url} alt={m.name ?? 'Lampiran'} className="max-h-72 w-full object-cover" />
                  ) : (
                    <div className="flex h-32 flex-col items-center justify-center gap-1 text-xs text-on-surface-variant">
                      {m.failed ? <><Icon name="alert" size={18} /> Gagal</> : <><Spinner size={16} /> Mengunggah…</>}
                    </div>
                  )}
                  {!m.uploading ? (
                    <button type="button" aria-label="Hapus gambar" className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/75"
                      onClick={() => patchItem(idx, { media: it.media.filter((x) => x.id !== m.id) })}><Icon name="x" size={16} /></button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}

          {idx === 0 && it.poll ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-surface-container p-3">
              <div className="flex items-center justify-between text-xs font-medium text-on-surface-variant">
                <span>Polling</span>
                <button type="button" className="icon-btn h-8 w-8" aria-label="Hapus polling" onClick={() => patchItem(idx, { poll: null })}><Icon name="x" size={16} /></button>
              </div>
              {it.poll.options.map((o, oi) => (
                <input key={oi} className="field !rounded-xl" maxLength={25} placeholder={`Pilihan ${oi + 1}`} value={o}
                  aria-label={`Pilihan polling ${oi + 1}`}
                  onChange={(e) => patchItem(idx, { poll: { ...it.poll!, options: it.poll!.options.map((x, xi) => (xi === oi ? e.target.value : x)) } })} />
              ))}
              {it.poll.options.length < 4 ? (
                <button type="button" className="btn btn-text btn-sm self-start" onClick={() => patchItem(idx, { poll: { ...it.poll!, options: [...it.poll!.options, ''] } })}><Icon name="plus" size={14} /> Tambah pilihan</button>
              ) : null}
              <label className="flex items-center gap-2 text-xs text-on-surface-variant">
                Durasi
                <select aria-label="Durasi polling" className="field !w-auto !rounded-xl !py-1.5 text-sm" value={it.poll.duration}
                  onChange={(e) => patchItem(idx, { poll: { ...it.poll!, duration: Number(e.target.value) } })}>
                  {POLL_DURATIONS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
                </select>
              </label>
            </div>
          ) : null}

          <div className="flex items-center gap-1 pl-0 sm:pl-1">
            <input ref={(el) => { fileInputs.current[idx] = el; }} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden
              onChange={(e) => { if (e.target.files) void addFiles(idx, e.target.files); e.target.value = ''; }} />
            <button type="button" className="icon-btn text-primary" aria-label="Tambah gambar" title="Tambah gambar (maks 4)"
              disabled={it.media.length >= MAX_IMAGES || editMode} onClick={() => fileInputs.current[idx]?.click()}><Icon name="image" size={20} /></button>
            <button type="button" className="icon-btn text-primary" aria-label="Tambah polling" title="Polling"
              disabled={Boolean(it.poll) || editMode || items.length > 1} onClick={() => patchItem(idx, { poll: { options: ['', ''], duration: 1440 } })}><Icon name="poll" size={20} /></button>
            {!editMode && !replyTo && !quoted && idx === items.length - 1 && items.length < 12 ? (
              <button type="button" className="icon-btn text-primary" aria-label="Tambah utas" title="Tambah utas"
                onClick={() => setItems((prev) => [...prev, { body: '', media: [], poll: null, uploading: 0 }])}><Icon name="plus" size={20} /></button>
            ) : null}
            {idx > 0 ? (
              <button type="button" className="btn btn-text btn-sm ml-auto text-on-surface-variant" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}>Hapus bagian</button>
            ) : null}
            {idx === 0 ? (
              <div className="ml-auto flex items-center gap-3">
                <span className="hidden text-xs text-on-surface-variant sm:inline">{items.length > 1 ? `${items.length} bagian` : ''}</span>
                <span className={cn('flex items-center gap-1 text-xs tabular-nums', remaining < 0 ? 'text-error' : remaining <= 20 ? 'text-tertiary' : 'text-on-surface-variant')} aria-label={`${remaining} karakter tersisa`}>
                  <svg viewBox="0 0 24 24" width="20" height="20" className="-rotate-90">
                    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
                    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeDasharray={`${(counterPct / 100) * 56.55} 56.55`} strokeLinecap="round" />
                  </svg>
                  {totalChars > 200 ? remaining : ''}
                </span>
              </div>
            ) : null}
          </div>
          {it.body.length > MAX_BODY ? <p className="text-xs text-error">Post ini melebihi {MAX_BODY} karakter sebanyak {it.body.length - MAX_BODY}.</p> : null}
        </div>
      ))}

      {replyTo && !editMode ? (
        <label className="flex items-center gap-2 text-xs text-on-surface-variant">
          <Icon name="globe" size={14} />
          <span>Balasan bisa dilihat:</span>
          <select className="field !w-auto !rounded-xl !py-1 text-xs" value={replyScope} onChange={(e) => setReplyScope(e.target.value as typeof replyScope)} aria-label="Siapa yang bisa membalas">
            <option value="anyone">Semua orang</option>
            <option value="following">Yang kamu ikuti</option>
            <option value="mentioned">Yang disebut saja</option>
          </select>
        </label>
      ) : null}
      {threadMode ? <p className="text-xs text-on-surface-variant">Utas: {items.length} bagian, total {totalChars} karakter.</p> : null}
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}

      <div className="flex items-center justify-between gap-2">
        {editMode ? <span /> : (
          <button type="button" className="btn btn-text btn-sm text-on-surface-variant" onClick={() => void saveDraft()} disabled={busy || anyUploading || totalChars === 0}>
            <Icon name="drafts" size={16} /> Simpan draft
          </button>
        )}
        <div className="flex items-center gap-2">
          {onClose ? <button type="button" className="btn btn-text" onClick={onClose} disabled={busy}>Batal</button> : null}
          <button type="button" className="btn btn-filled" onClick={() => void submit()} disabled={!canSubmit}>
            {busy ? <Spinner size={16} /> : null}
            {editMode ? 'Simpan perubahan' : replyTo ? 'Balas' : 'Post'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function useComposerData(quotedId: string | null | undefined) {
  const [quoted, setQuoted] = useState<PostView | null>(null);
  useEffect(() => {
    if (!quotedId) { setQuoted(null); return; }
    let alive = true;
    api<PostView>(`/api/posts/${quotedId}`).then((p) => { if (alive) setQuoted(p); }).catch(() => { if (alive) setQuoted(null); });
    return () => { alive = false; };
  }, [quotedId]);
  return quoted;
}

export function useBodyChars(v: string) { return useMemo(() => v.length, [v]); }
