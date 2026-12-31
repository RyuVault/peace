'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { Icon } from '@/components/icon';
import { InlineMessage, Spinner } from '@/components/ui';

export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsRestore, setNeedsRestore] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!identifier.trim() || !password) { setError('Email/username dan password wajib diisi.'); return; }
    setBusy(true); setError(null); setNeedsRestore(false);
    try {
      const res = await api<{ user: { id: string; username: string | null; needs?: string | null }; has_profile: boolean }>('/api/auth/login', { body: { identifier: identifier.trim(), password } });
      if (res.user.needs || !res.has_profile || !res.user.username) { router.replace('/signup'); return; }
      router.replace('/');
      router.refresh();
    } catch (err) {
      setError(errMessage(err));
      if ((err as { code?: string }).code === 'account_deactivated') setNeedsRestore(true);
      setBusy(false);
    }
  };

  return (
    <div className="animate-fade-up">
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight">Selamat datang kembali</h1>
      <p className="mt-2 text-sm text-on-surface-variant">Masuk untuk lanjut ke timeline dan percakapanmu.</p>
      <form onSubmit={submit} className="mt-8 flex flex-col gap-4" noValidate>
        {error ? (
          <InlineMessage tone="error">
            {error}
            {needsRestore ? <> <Link href="/reactivate" className="font-semibold underline">Aktifkan kembali akun</Link></> : null}
          </InlineMessage>
        ) : null}
        <label htmlFor="login-id">
          <span className="field-label">Email atau username</span>
          <input id="login-id" name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} className="field !h-12 !rounded-2xl"
            placeholder="nama@email.com atau username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoFocus />
        </label>
        <label htmlFor="login-pw">
          <span className="field-label">Password</span>
          <span className="relative block">
            <input id="login-pw" name="password" type={show ? 'text' : 'password'} autoComplete="current-password" className="field !h-12 !rounded-2xl !pr-12"
              placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setShow((v) => !v)}
              aria-label={show ? 'Sembunyikan password' : 'Tampilkan password'}><Icon name="eye" size={18} /></button>
          </span>
        </label>
        <div className="flex justify-end">
          <Link href="/forgot" className="text-sm font-medium text-primary hover:underline">Lupa password?</Link>
        </div>
        <button type="submit" className="btn btn-filled btn-lg btn-block mt-2" disabled={busy}>{busy ? <Spinner size={18} /> : null} Masuk</button>
      </form>
      <div className="mt-8 rounded-3xl bg-surface-container-low px-5 py-4 text-center text-sm text-on-surface-variant">
        Belum punya akun? <Link href="/signup" className="font-semibold text-primary hover:underline">Daftar sekarang</Link>
      </div>
    </div>
  );
}
