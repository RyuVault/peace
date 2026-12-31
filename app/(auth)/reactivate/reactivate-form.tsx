'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { InlineMessage, Spinner } from '@/components/ui';

export function ReactivateForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!identifier.trim() || !password) { setError('Isi email/username dan password.'); return; }
    setBusy(true); setError(null);
    try {
      await api('/api/auth/restore', { body: { identifier: identifier.trim(), password } });
      router.replace('/');
      router.refresh();
    } catch (err) { setError(errMessage(err)); setBusy(false); }
  };

  return (
    <div className="animate-fade-up">
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight">Aktifkan kembali akun</h1>
      <p className="mt-2 text-sm text-on-surface-variant">Akun yang dinonaktifkan masih bisa dipulihkan dalam 30 hari. Masuk dengan kredensial lamamu untuk mengaktifkannya lagi.</p>
      {error ? <div className="mt-4"><InlineMessage tone="error">{error}</InlineMessage></div> : null}
      <form onSubmit={submit} className="mt-7 flex flex-col gap-4" noValidate>
        <label htmlFor="rs-id">
          <span className="field-label">Email atau username</span>
          <input id="rs-id" autoComplete="username" autoCapitalize="none" className="field !h-12 !rounded-2xl" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoFocus />
        </label>
        <label htmlFor="rs-pw">
          <span className="field-label">Password</span>
          <input id="rs-pw" type="password" autoComplete="current-password" className="field !h-12 !rounded-2xl" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="btn btn-filled btn-lg btn-block" disabled={busy}>{busy ? <Spinner size={18} /> : null} Aktifkan kembali</button>
      </form>
      <p className="mt-8 text-center text-sm text-on-surface-variant"><Link href="/login" className="font-semibold text-primary hover:underline">Kembali ke halaman masuk</Link></p>
    </div>
  );
}
