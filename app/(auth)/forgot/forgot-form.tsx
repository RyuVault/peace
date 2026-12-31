'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { InlineMessage, Spinner } from '@/components/ui';

export function ForgotForm() {
  const [step, setStep] = useState<'email' | 'reset' | 'done'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim()) { setError('Isi email kamu dulu.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await api<{ sent: boolean; resend_after: number; dev_code?: string }>('/api/auth/password/forgot', { body: { email: email.trim().toLowerCase() } });
      setDevCode(res.dev_code ?? null);
      setResendAt(Date.now() + (res.resend_after || 60) * 1000);
      setStep('reset');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const reset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (code.trim().length < 4) { setError('Masukkan kode yang kami kirim.'); return; }
    if (password.length < 8) { setError('Password baru minimal 8 karakter.'); return; }
    setBusy(true); setError(null);
    try {
      await api('/api/auth/password/reset', { body: { email: email.trim().toLowerCase(), code: code.trim(), password } });
      setStep('done');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const left = Math.max(0, Math.ceil((resendAt - now) / 1000));

  if (step === 'done') {
    return (
      <div className="animate-fade-up text-center">
        <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 5 5 9-10" /></svg>
        </span>
        <h1 className="text-[28px] font-semibold tracking-tight">Password sudah diganti</h1>
        <p className="mt-2 text-sm text-on-surface-variant">Semua sesi lain sudah dikeluarkan. Silakan masuk dengan password baru.</p>
        <Link href="/login" className="btn btn-filled btn-lg btn-block mt-8">Ke halaman masuk</Link>
      </div>
    );
  }

  return (
    <div className="animate-fade-up">
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight">Lupa password</h1>
      <p className="mt-2 text-sm text-on-surface-variant">{step === 'email' ? 'Masukkan email akunmu, kami kirim kode untuk membuat password baru.' : 'Masukkan kode dari email dan password barumu.'}</p>
      {error ? <div className="mt-4"><InlineMessage tone="error">{error}</InlineMessage></div> : null}
      {step === 'email' ? (
        <form onSubmit={send} className="mt-7 flex flex-col gap-4" noValidate>
          <label htmlFor="fp-email">
            <span className="field-label">Email</span>
            <input id="fp-email" type="email" autoComplete="email" autoCapitalize="none" className="field !h-12 !rounded-2xl" placeholder="nama@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </label>
          <button type="submit" className="btn btn-filled btn-lg btn-block" disabled={busy}>{busy ? <Spinner size={18} /> : null} Kirim kode</button>
        </form>
      ) : (
        <form onSubmit={reset} className="mt-7 flex flex-col gap-4" noValidate>
          {devCode ? <InlineMessage tone="info">Mode pengembangan lokal: kode reset kamu <span className="font-mono text-base font-bold tracking-widest">{devCode}</span></InlineMessage> : null}
          <label htmlFor="fp-code">
            <span className="field-label">Kode reset</span>
            <input id="fp-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="field !h-14 !rounded-2xl text-center !text-2xl font-semibold tracking-[0.4em]" placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
          </label>
          <label htmlFor="fp-pw">
            <span className="field-label">Password baru</span>
            <input id="fp-pw" type="password" autoComplete="new-password" className="field !h-12 !rounded-2xl" placeholder="Minimal 8 karakter" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-filled btn-lg btn-block" disabled={busy}>{busy ? <Spinner size={18} /> : null} Simpan password baru</button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" className="btn btn-text btn-sm !px-2" onClick={() => { setStep('email'); setError(null); }}>Ganti email</button>
            <button type="button" className="btn btn-text btn-sm !px-2" disabled={busy || left > 0} onClick={(e) => void send(e)}>{left > 0 ? `Kirim ulang dalam ${left} dtk` : 'Kirim ulang kode'}</button>
          </div>
        </form>
      )}
      <p className="mt-8 text-center text-sm text-on-surface-variant">Ingat password-nya? <Link href="/login" className="font-semibold text-primary hover:underline">Masuk</Link></p>
    </div>
  );
}
