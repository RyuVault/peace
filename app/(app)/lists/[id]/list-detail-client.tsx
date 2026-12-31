'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useApiData, useDebounced, usePaged } from '@/lib/client/hooks';
import type { PostView, UserSummary } from '@/lib/client/types';
import { useComposer, useToast } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { Avatar } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { PostList } from '@/components/post-list';
import { InlineMessage, Modal, Spinner } from '@/components/ui';
import { formatCount } from '@/lib/utils';

interface ListInfo { id: string; name: string; description: string; is_private: boolean; owner_username?: string; member_count?: number; subscriber_count?: number; subscribed?: boolean; is_owner?: boolean }
interface ListDetail { list: ListInfo; members: UserSummary[] }

export function ListDetailClient({ id }: { id: string }) {
  const router = useRouter();
  const toast = useToast();
  const composer = useComposer();
  const q = useApiData<ListDetail>(`/api/lists/${id}`, [id]);
  const state = usePaged<PostView>((cursor) => `/api/lists/${id}?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, [id]);
  const [busySub, setBusySub] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [addQ, setAddQ] = useState('');
  const dq = useDebounced(addQ.trim(), 250);
  const search = useApiData<{ items: UserSummary[] }>(addOpen && dq ? `/api/search/users?q=${encodeURIComponent(dq)}` : null, [dq, addOpen]);
  const [mutBusy, setMutBusy] = useState<string | null>(null);
  const [editName, setEditName] = useState(''); const [editDesc, setEditDesc] = useState(''); const [editPriv, setEditPriv] = useState(true);
  const [editErr, setEditErr] = useState<string | null>(null); const [saving, setSaving] = useState(false);
  const [delOpen, setDelOpen] = useState(false); const [deleting, setDeleting] = useState(false);
  const [errBar, setErrBar] = useState<string | null>(null);
  const errTimer = useRef<number | null>(null);

  const flash = (msg: string) => { setErrBar(msg); if (errTimer.current) window.clearTimeout(errTimer.current); errTimer.current = window.setTimeout(() => setErrBar(null), 4000); };

  const toggleSub = async () => {
    const l = q.data?.list; if (!l || busySub) return;
    setBusySub(true);
    try {
      await api(`/api/lists/${id}/subscribe`, { method: l.subscribed ? 'DELETE' : 'POST' });
      q.reload();
      toast.show(l.subscribed ? 'Berhenti berlangganan list.' : 'Berlangganan list.');
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setBusySub(false); }
  };

  const openEdit = () => {
    const l = q.data?.list; if (!l) return;
    setEditName(l.name); setEditDesc(l.description ?? ''); setEditPriv(l.is_private); setEditErr(null); setEditOpen(true);
  };
  const saveEdit = async () => {
    if (saving) return;
    if (!editName.trim()) { setEditErr('Nama list wajib diisi.'); return; }
    setSaving(true); setEditErr(null);
    try {
      await api(`/api/lists/${id}`, { method: 'PATCH', body: { name: editName.trim(), description: editDesc.trim(), is_private: editPriv } });
      setEditOpen(false); q.reload(); toast.show('List diperbarui.');
    } catch (err) { setEditErr(errMessage(err)); } finally { setSaving(false); }
  };
  const removeList = async () => {
    setDeleting(true);
    try { await api(`/api/lists/${id}`, { method: 'DELETE' }); toast.show('List dihapus.'); router.replace('/lists'); }
    catch (err) { toast.show(errMessage(err), 'error'); setDeleting(false); }
  };

  const addMember = async (u: UserSummary) => {
    setMutBusy(u.username);
    try { await api(`/api/lists/${id}/members/${encodeURIComponent(u.username)}`, { method: 'PUT' }); q.reload(); toast.show(`@${u.username} ditambahkan ke list.`); }
    catch (err) { flash(errMessage(err)); } finally { setMutBusy(null); }
  };
  const removeMember = async (u: UserSummary) => {
    setMutBusy(u.username);
    try { await api(`/api/lists/${id}/members/${encodeURIComponent(u.username)}`, { method: 'DELETE' }); q.reload(); state.reload(); }
    catch (err) { flash(errMessage(err)); } finally { setMutBusy(null); }
  };

  if (q.status === 'loading' && !q.data) {
    return <div><PageHeader title="List" back="/lists" /><div className="px-4 py-4"><div className="skeleton h-6 w-40" /><div className="skeleton mt-3 h-4 w-64" /><div className="skeleton mt-4 h-24 w-full rounded-2xl" /></div></div>;
  }
  if (q.status === 'error' || !q.data) {
    return (
      <div>
        <PageHeader title="List" back="/lists" />
        <div className="px-6 py-16 text-center">
          <h2 className="text-lg font-semibold">List tidak bisa ditampilkan</h2>
          <p className="mt-1 text-sm text-on-surface-variant">{errMessage(q.error)}</p>
          <Link href="/lists" className="btn btn-tonal btn-sm mt-5">Kembali ke List</Link>
        </div>
      </div>
    );
  }

  const { list, members } = q.data;
  const memberNames = new Set(members.map((m) => m.username));

  return (
    <div>
      <PageHeader title={list.name} subtitle={`${formatCount(list.member_count ?? members.length)} anggota · ${formatCount(list.subscriber_count ?? 0)} pelanggan`} back="/lists" actions={
        list.is_owner ? (
          <>
            <button type="button" className="icon-btn" aria-label="Edit list" onClick={openEdit}><Icon name="edit" size={18} /></button>
            <button type="button" className="icon-btn text-on-surface-variant hover:text-error" aria-label="Hapus list" onClick={() => setDelOpen(true)}><Icon name="trash" size={18} /></button>
          </>
        ) : (
          <button type="button" className={`btn btn-sm ${list.subscribed ? 'btn-outlined' : 'btn-filled'}`} disabled={busySub} onClick={() => void toggleSub()}>{busySub ? <Spinner size={13} /> : null} {list.subscribed ? 'Berhenti langganan' : 'Berlangganan'}</button>
        )
      } />

      <div className="border-b border-outline-variant/40 px-4 py-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-on-surface-variant">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-container-high px-2.5 py-1"><Icon name={list.is_private ? 'lock' : 'globe'} size={12} /> {list.is_private ? 'Privat' : 'Publik'}</span>
          <span>oleh <Link href={`/u/${list.owner_username}`} className="font-medium text-on-surface hover:underline">@{list.owner_username}</Link></span>
        </div>
        {list.description ? <p className="mt-2 text-[15px] leading-relaxed">{list.description}</p> : null}
        {errBar ? <div className="mt-3"><InlineMessage tone="error">{errBar}</InlineMessage></div> : null}

        <div className="mt-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Anggota</h2>
          {list.is_owner ? <button type="button" className="btn btn-tonal btn-sm !h-8" onClick={() => { setAddQ(''); setAddOpen(true); }}><Icon name="user-plus" size={15} /> Tambah</button> : null}
        </div>
        {members.length === 0 ? <p className="mt-2 text-sm text-on-surface-variant">Belum ada anggota. {list.is_owner ? 'Tambahkan akun untuk mulai mengisi timeline list ini.' : ''}</p> : null}
        <ul className="mt-2 flex flex-wrap gap-2">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-2 rounded-full bg-surface-container py-1 pl-1 pr-2.5">
              <Link href={`/u/${m.username}`} className="flex items-center gap-2"><Avatar user={m} size={26} /><span className="max-w-[140px] truncate text-sm">{m.display_name}</span></Link>
              {list.is_owner ? <button type="button" className="text-on-surface-variant hover:text-error" aria-label={`Keluarkan @${m.username}`} disabled={mutBusy === m.username} onClick={() => void removeMember(m)}><Icon name="x" size={14} /></button> : null}
            </li>
          ))}
        </ul>
      </div>

      <PostList state={state} onReply={(p) => composer.openComposer({ replyTo: p })}
        empty={{ icon: 'list', title: 'Belum ada post di list ini', text: list.is_owner ? (members.length === 0 ? 'Tambahkan anggota dulu supaya post mereka muncul.' : 'Anggota list ini belum posting apa-apa.') : 'Anggota list ini belum posting apa-apa.' }} />

      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit list" size="sm">
        <div className="flex flex-col gap-3">
          {editErr ? <InlineMessage tone="error">{editErr}</InlineMessage> : null}
          <label className="field-label" htmlFor="el-name">Nama</label>
          <input id="el-name" className="field" maxLength={50} value={editName} onChange={(e) => setEditName(e.target.value)} />
          <label className="field-label" htmlFor="el-desc">Deskripsi</label>
          <input id="el-desc" className="field" maxLength={100} value={editDesc} onChange={(e) => setEditDesc(e.target.value)} />
          <label className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container-high px-3.5 py-3 text-sm">
            <span className="font-medium">List privat</span>
            <input type="checkbox" className="h-5 w-5 accent-[var(--md-primary)]" checked={editPriv} onChange={(e) => setEditPriv(e.target.checked)} />
          </label>
          <div className="mt-1 flex justify-end gap-2">
            <button type="button" className="btn btn-text btn-sm" onClick={() => setEditOpen(false)}>Batal</button>
            <button type="button" className="btn btn-filled btn-sm" disabled={saving} onClick={() => void saveEdit()}>{saving ? <Spinner size={14} /> : null} Simpan</button>
          </div>
        </div>
      </Modal>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Tambah anggota" size="md">
        <label className="relative block">
          <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant" />
          <input autoFocus type="search" value={addQ} onChange={(e) => setAddQ(e.target.value)} placeholder="Cari akun untuk ditambahkan" aria-label="Cari akun" className="field !h-11 !rounded-full !border-transparent !bg-surface-container-high !pl-11 focus:!border-primary focus:!bg-surface" />
        </label>
        <div className="mt-3 -mx-2 max-h-[46vh] overflow-y-auto">
          {!dq ? <p className="px-2 py-4 text-center text-sm text-on-surface-variant">Ketik nama atau username.</p> : null}
          {search.status === 'loading' && !search.data ? <div className="px-2">{[0, 1].map((i) => <div key={i} className="skeleton my-2 h-12 w-full" />)}</div> : null}
          {search.data?.items.length === 0 ? <p className="px-2 py-4 text-center text-sm text-on-surface-variant">Tidak ada akun yang cocok.</p> : null}
          {search.data?.items.map((u) => {
            const already = memberNames.has(u.username);
            return (
              <div key={u.id} className="flex items-center gap-3 rounded-2xl px-2 py-2">
                <Avatar user={u} size={40} />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{u.display_name}</span><span className="block truncate text-xs text-on-surface-variant">@{u.username}</span></span>
                <button type="button" className="btn btn-tonal btn-sm !h-8" disabled={already || mutBusy !== null} onClick={() => void addMember(u)}>{mutBusy === u.username ? <Spinner size={13} /> : already ? 'Ditambahkan' : 'Tambah'}</button>
              </div>
            );
          })}
        </div>
      </Modal>

      <Modal open={delOpen} onClose={() => setDelOpen(false)} title="Hapus list ini?" size="sm">
        <p className="text-sm text-on-surface-variant">List "{list.name}" beserta daftar anggotanya akan dihapus. Postingan anggota tidak ikut terhapus.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-text btn-sm" onClick={() => setDelOpen(false)}>Batal</button>
          <button type="button" className="btn btn-filled btn-sm !bg-error !text-on-error" disabled={deleting} onClick={() => void removeList()}>{deleting ? <Spinner size={14} /> : null} Hapus list</button>
        </div>
      </Modal>
    </div>
  );
}
