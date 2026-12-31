'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useComposer, useToast } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/ui';
import { timeAgo } from '@/lib/utils';

interface DraftItemLike { body?: string; media_ids?: string[]; poll?: unknown; quoted_post_id?: string | null }
interface Draft { id: string; items: DraftItemLike[]; reply_to_post_id: string | null; created_at: string; updated_at: string }

export function DraftsClient() {
  const toast = useToast();
  const composer = useComposer();
  const router = useRouter();
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await api<{ items: Draft[] }>('/api/drafts'); setDrafts(r.items); setError(null); }
    catch (err) { setError(errMessage(err)); setDrafts((p) => p ?? []); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const remove = async (d: Draft) => {
    setBusy(d.id);
    try { await api(`/api/drafts/${d.id}`, { method: 'DELETE' }); setDrafts((prev) => (prev ?? []).filter((x) => x.id !== d.id)); }
    catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusy(null); }
  };

  const resume = (d: Draft) => {
    composer.openComposer({ draft: { id: d.id, items: d.items }, onDone: () => { router.push('/'); } });
  };

  return (
    <div>
      <PageHeader title="Draf" subtitle="Belum terkirim" back="/" />
      {drafts === null ? <div className="px-4">{[0, 1, 2].map((i) => <div key={i} className="skeleton my-3 h-20 w-full" />)}</div> : null}
      {drafts && error ? <p className="px-4 py-6 text-sm text-on-surface-variant">{error}</p> : null}
      {drafts && !error && drafts.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-16 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="edit" size={28} /></span>
          <h2 className="text-lg font-semibold">Tidak ada draf</h2>
          <p className="mt-1 max-w-xs text-sm text-on-surface-variant">Draf tersimpan otomatis saat kamu menutup composer sebelum mengirim.</p>
          <button type="button" className="btn btn-filled btn-sm mt-5" onClick={() => composer.openComposer()}><Icon name="edit" size={15} /> Tulis post</button>
        </div>
      ) : null}
      {drafts && drafts.length > 0 ? (
        <ul className="divide-y divide-outline-variant/30">
          {drafts.map((d) => {
            const first = d.items[0] ?? {};
            const extra = d.items.length - 1;
            const preview = (first.body ?? '').trim() || (first.media_ids?.length ? '📷 Media' : first.poll ? '📊 Polling' : '(tanpa teks)');
            return (
              <li key={d.id} className="flex items-start gap-3 px-4 py-3.5">
                <button type="button" onClick={() => resume(d)} className="min-w-0 flex-1 text-left">
                  <span className="line-clamp-2 block text-[15px] leading-snug">{preview}</span>
                  <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-on-surface-variant">
                    <span>Draf · {timeAgo(d.updated_at)}</span>
                    {extra > 0 ? <span>· +{extra} post lain</span> : null}
                    {d.reply_to_post_id ? <span>· balasan</span> : null}
                  </span>
                </button>
                <button type="button" className="btn btn-tonal btn-sm shrink-0" onClick={() => resume(d)}>Lanjutkan</button>
                <button type="button" className="icon-btn shrink-0 text-on-surface-variant hover:text-error" aria-label="Hapus draf" disabled={busy === d.id} onClick={() => void remove(d)}>
                  {busy === d.id ? <Spinner size={15} /> : <Icon name="trash" size={17} />}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
