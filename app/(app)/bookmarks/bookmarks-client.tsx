'use client';

import Link from 'next/link';
import { useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { usePaged } from '@/lib/client/hooks';
import type { PostView } from '@/lib/client/types';
import { useComposer, useToast } from '@/components/providers';
import { PageHeader } from '@/components/app-shell';
import { PostList } from '@/components/post-list';
import { Icon } from '@/components/icon';
import { Modal, Spinner } from '@/components/ui';

export function BookmarksClient() {
  const toast = useToast();
  const composer = useComposer();
  const state = usePaged<PostView>((cursor) => `/api/bookmarks${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, []);
  const [confirm, setConfirm] = useState(false);
  const [clearing, setClearing] = useState(false);

  const clear = async () => {
    setClearing(true);
    try {
      await api('/api/bookmarks', { method: 'DELETE' });
      state.setItems([]);
      state.reload();
      setConfirm(false);
      toast.show('Semua markah dibersihkan.');
    } catch (err) { toast.show(errMessage(err), 'error'); } finally { setClearing(false); }
  };

  return (
    <div>
      <PageHeader title="Markah" subtitle="Post yang kamu simpan" back="/" actions={
        state.items.length > 0 ? <button type="button" className="btn btn-text btn-sm text-error" onClick={() => setConfirm(true)}>Bersihkan</button> : null
      } />
      <PostList state={state} onReply={(p) => composer.openComposer({ replyTo: p })}
        empty={{
          icon: 'bookmark',
          title: 'Simpan post untuk dibaca nanti',
          text: 'Ketuk ikon markah di sebuah post, dan post itu muncul di sini secara privat.',
          action: <Link href="/explore" className="btn btn-filled btn-sm"><Icon name="search" size={15} /> Jelajahi post</Link>,
        }} />
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Bersihkan semua markah?" size="sm">
        <p className="text-sm text-on-surface-variant">Semua post yang kamu simpan akan dilepas dari markah. Post-nya sendiri tetap ada.</p>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn btn-text btn-sm" onClick={() => setConfirm(false)}>Batal</button>
          <button type="button" className="btn btn-filled btn-sm !bg-error !text-on-error" disabled={clearing} onClick={() => void clear()}>{clearing ? <Spinner size={14} /> : null} Ya, bersihkan</button>
        </div>
      </Modal>
    </div>
  );
}
