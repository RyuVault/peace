'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useToast } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { Icon } from '@/components/icon';
import { InlineMessage, Modal, Spinner } from '@/components/ui';
import { formatCount } from '@/lib/utils';

interface ListInfo { id: string; name: string; description: string; is_private: boolean; owner_username?: string; member_count?: number; subscriber_count?: number; subscribed?: boolean; is_owner?: boolean; updated_at: string }

export function ListsClient() {
  const toast = useToast();
  const [items, setItems] = useState<ListInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [priv, setPriv] = useState(true);
  const [busy, setBusy] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ items: ListInfo[] }>('/api/lists').then((r) => { setItems(r.items); setError(null); }).catch((err) => { setError(errMessage(err)); setItems((p) => p ?? []); });
  }, []);
  useEffect(() => { load(); }, [load]);

  const create = async () => {
    if (busy) return;
    if (!name.trim()) { setFormErr('Nama list wajib diisi.'); return; }
    setBusy(true); setFormErr(null);
    try {
      const r = await api<{ list: ListInfo }>('/api/lists', { body: { name: name.trim(), description: desc.trim() || undefined, is_private: priv } });
      toast.show(`List "${r.list.name}" dibuat.`);
      setOpen(false); setName(''); setDesc(''); setPriv(true);
      load();
    } catch (err) { setFormErr(errMessage(err)); } finally { setBusy(false); }
  };

  return (
    <div>
      <PageHeader title="List" subtitle="Koleksi akun pilihanmu" back="/" actions={
        <button type="button" className="btn btn-filled btn-sm !rounded-full" onClick={() => { setFormErr(null); setOpen(true); }}><Icon name="plus" size={16} /> Buat</button>
      } />
      <div className="px-4 py-3 text-sm text-on-surface-variant">Kelompokkan akun ke dalam list untuk membaca timeline khusus tanpa harus mengikuti mereka semua.</div>
      {items === null ? <div className="px-4">{[0, 1].map((i) => <div key={i} className="skeleton my-3 h-20 w-full" />)}</div> : null}
      {items && error ? <p className="px-4 py-6 text-sm text-on-surface-variant">{error}</p> : null}
      {items && !error && items.length === 0 ? (
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <span className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon name="list" size={28} /></span>
          <h2 className="text-lg font-semibold">Belum ada list</h2>
          <p className="mt-1 max-w-xs text-sm text-on-surface-variant">Buat list pertama, misalnya "Teknologi" atau "Teman kantor".</p>
          <button type="button" className="btn btn-filled btn-sm mt-5" onClick={() => setOpen(true)}><Icon name="plus" size={16} /> Buat list</button>
        </div>
      ) : null}
      {items && items.length > 0 ? (
        <ul className="grid gap-3 px-4 pb-6 sm:grid-cols-2">
          {items.map((l) => (
            <li key={l.id}>
              <Link href={`/lists/${l.id}`} className="block h-full rounded-[24px] border border-outline-variant/50 bg-surface-container-low p-4 transition-colors hover:bg-surface-container">
                <span className="flex items-start justify-between gap-2">
                  <span className="truncate text-[16px] font-semibold">{l.name}</span>
                  <span className="flex shrink-0 items-center gap-1 rounded-full bg-surface-container-high px-2 py-0.5 text-[11px] text-on-surface-variant"><Icon name={l.is_private ? 'lock' : 'globe'} size={12} /> {l.is_private ? 'Privat' : 'Publik'}</span>
                </span>
                {l.description ? <span className="mt-1 line-clamp-2 block text-sm text-on-surface-variant">{l.description}</span> : null}
                <span className="mt-3 flex items-center gap-3 text-xs text-on-surface-variant">
                  <span>{formatCount(l.member_count ?? 0)} anggota</span>
                  <span>{formatCount(l.subscriber_count ?? 0)} pelanggan</span>
                  <span className="ml-auto truncate">{l.is_owner ? 'Milikmu' : `oleh @${l.owner_username ?? ''}`}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <Modal open={open} onClose={() => setOpen(false)} title="Buat list baru" size="sm">
        <div className="flex flex-col gap-3">
          {formErr ? <InlineMessage tone="error">{formErr}</InlineMessage> : null}
          <label className="field-label" htmlFor="list-name">Nama list</label>
          <input id="list-name" className="field" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} placeholder="Misal: Fotografi" autoFocus />
          <label className="field-label" htmlFor="list-desc">Deskripsi <span className="font-normal text-on-surface-variant">(opsional)</span></label>
          <input id="list-desc" className="field" maxLength={100} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Tentang list ini" />
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container-high px-3.5 py-3 text-sm">
            <span><span className="block font-medium">List privat</span><span className="block text-xs text-on-surface-variant">Hanya kamu dan pelanggan yang bisa melihat</span></span>
            <input type="checkbox" className="h-5 w-5 accent-[var(--md-primary)]" checked={priv} onChange={(e) => setPriv(e.target.checked)} />
          </label>
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className="btn btn-text btn-sm" onClick={() => setOpen(false)}>Batal</button>
            <button type="button" className="btn btn-filled btn-sm" disabled={busy} onClick={() => void create()}>{busy ? <Spinner size={14} /> : null} Buat list</button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
