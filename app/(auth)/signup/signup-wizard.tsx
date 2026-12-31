'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, errMessage } from '@/lib/client/api';
import { useDebounced } from '@/lib/client/hooks';
import type { UserSummary } from '@/lib/client/types';
import { Icon } from '@/components/icon';
import { InlineMessage, Spinner } from '@/components/ui';
import { TOPICS } from '@/lib/constants';
import { cn } from '@/lib/utils';

type Step = 'start' | 'verify' | 'password' | 'profile';

const TOPIC_LABEL: Record<string, string> = {
  tech: 'Teknologi', news: 'Berita', sports: 'Olahraga', entertainment: 'Hiburan', music: 'Musik', art: 'Seni & Desain',
  gaming: 'Gaming', food: 'Kuliner', travel: 'Perjalanan', science: 'Sains', politics: 'Politik', business: 'Bisnis',
};

function passwordScore(pw: string): { score: 0 | 1 | 2 | 3; hint: string } {
  if (pw.length < 8) return { score: 0, hint: 'Minimal 8 karakter.' };
  let variety = 0;
  if (/[a-z]/.test(pw)) variety++;
  if (/[A-Z]/.test(pw)) variety++;
  if (/\d/.test(pw)) variety++;
  if (/[^A-Za-z0-9]/.test(pw)) variety++;
  if (pw.length >= 12 && variety >= 3) return { score: 3, hint: 'Kuat. Siap dipakai.' };
  if (variety >= 2 && pw.length >= 8) return { score: 2, hint: 'Cukup kuat. Tambah variasi biar makin aman.' };
  return { score: 1, hint: 'Lemah. Campur huruf besar, angka, atau simbol.' };
}

const STEP_TITLES: Record<Step, string> = {
  start: 'Buat akun Peace',
  verify: 'Cek email kamu',
  password: 'Buat password',
  profile: 'Atur profilmu',
};

const STEP_NUM: Record<Step, number> = { start: 1, verify: 2, password: 3, profile: 4 };

export function SignupWizard() {
  const router = useRouter();
  const [step, setStep] = useState<Step>('start');
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | null>(null);

  // start
  const [email, setEmail] = useState('');
  const [birthDate, setBirthDate] = useState('');
  // verify
  const [code, setCode] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  // password
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  // profile
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [interests, setInterests] = useState<string[]>([]);
  const [people, setPeople] = useState<UserSummary[]>([]);
  const [follows, setFollows] = useState<Set<string>>(new Set());
  const debouncedUsername = useDebounced(username.trim().toLowerCase(), 300);
  const [uname, setUname] = useState<{ state: 'idle' | 'checking' | 'ok' | 'taken' | 'invalid'; message?: string; suggestions?: string[] }>({ state: 'idle' });
  const lastChecked = useRef('');

  useEffect(() => {
    let alive = true;
    api<{ user: { username: string | null; needs: string | null } | null }>('/api/auth/session').then((res) => {
      if (!alive) return;
      const needs = res.user?.needs;
      if (needs === 'password') setStep('password');
      else if (needs === 'username' || needs === 'onboarding') setStep('profile');
      else if (res.user?.username) { router.replace('/'); return; }
      setChecking(false);
    }).catch(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, [router]);

  useEffect(() => {
    if (step !== 'verify') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [step]);

  useEffect(() => {
    if (step !== 'profile' || people.length > 0) return;
    api<{ items: UserSummary[] }>('/api/suggestions/users?limit=12').then((r) => setPeople(r.items)).catch(() => undefined);
  }, [step, people.length]);

  useEffect(() => {
    const u = debouncedUsername;
    if (!u) { setUname({ state: 'idle' }); return; }
    if (!/^[a-z0-9_]{3,15}$/.test(u)) { setUname({ state: 'invalid', message: 'Username 3–15 karakter: huruf kecil, angka, atau garis bawah.' }); return; }
    if (lastChecked.current === u) return;
    let alive = true;
    setUname({ state: 'checking' });
    api<{ available: boolean; valid: boolean; suggestions: string[]; reason: string | null }>(`/api/auth/username-available?username=${encodeURIComponent(u)}`)
      .then((r) => {
        if (!alive) return;
        lastChecked.current = u;
        if (r.available) setUname({ state: 'ok' });
        else setUname({ state: 'taken', message: r.reason ?? 'Username sudah dipakai.', suggestions: r.suggestions });
      })
      .catch((err) => { if (alive) setUname({ state: 'idle', message: errMessage(err) }); });
    return () => { alive = false; };
  }, [debouncedUsername]);

  const start = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !birthDate) { setError('Isi email dan tanggal lahir dulu.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await api<{ next: 'verify'; resend_after: number; dev_code?: string }>('/api/auth/signup/start', { body: { email: email.trim().toLowerCase(), birth_date: birthDate } });
      setResendAt(Date.now() + (res.resend_after || 60) * 1000);
      setDevCode(res.dev_code ?? null);
      setStep('verify');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const resend = async () => {
    if (busy || Date.now() < resendAt) return;
    setBusy(true); setError(null);
    try {
      const res = await api<{ resend_after: number; dev_code?: string }>('/api/auth/signup/start', { body: { email: email.trim().toLowerCase(), birth_date: birthDate } });
      setResendAt(Date.now() + (res.resend_after || 60) * 1000);
      setDevCode(res.dev_code ?? null);
      setCode('');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!code.trim()) { setError('Masukkan kode dari email.'); return; }
    setBusy(true); setError(null);
    try {
      const res = await api<{ next: 'password' | 'username' }>('/api/auth/signup/verify', { body: { email: email.trim().toLowerCase(), code: code.trim() } });
      setDevCode(null);
      setStep(res.next === 'password' ? 'password' : 'profile');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (password.length < 8) { setError('Password minimal 8 karakter.'); return; }
    if (password !== confirm) { setError('Konfirmasi password belum sama.'); return; }
    setBusy(true); setError(null);
    try {
      await api('/api/auth/signup/password', { body: { password } });
      setPassword(''); setConfirm('');
      setStep('profile');
    } catch (err) { setError(errMessage(err)); } finally { setBusy(false); }
  };

  const toggleInterest = (t: string) => setInterests((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : prev.length >= 12 ? prev : [...prev, t]));
  const toggleFollow = (u: string) => setFollows((prev) => { const n = new Set(prev); if (n.has(u)) n.delete(u); else n.add(u); return n; });

  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const u = username.trim().toLowerCase();
    if (uname.state !== 'ok') { setError(uname.message ?? 'Pilih username yang tersedia dulu.'); return; }
    if (!displayName.trim()) { setError('Nama tampilan wajib diisi.'); return; }
    setBusy(true); setError(null);
    try {
      await api('/api/auth/signup/complete', { body: { username: u, display_name: displayName.trim(), bio: bio.trim() || undefined, interests, follow_usernames: [...follows] } });
      router.replace('/');
      router.refresh();
    } catch (err) { setError(errMessage(err)); setBusy(false); }
  };

  const score = useMemo(() => passwordScore(password), [password]);
  const resendLeft = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const stepIdx = STEP_NUM[step];

  if (checking) return <div className="flex min-h-[40vh] items-center justify-center"><Spinner size={26} /></div>;

  return (
    <div className="animate-fade-up">
      <div className="mb-5 flex items-center gap-2" aria-label={`Langkah ${stepIdx} dari 4`}>
        {[1, 2, 3, 4].map((n) => <span key={n} className={cn('h-1.5 flex-1 rounded-full transition-colors', n <= stepIdx ? 'bg-primary' : 'bg-surface-container-highest')} />)}
        <span className="ml-1 text-xs tabular-nums text-on-surface-variant">{stepIdx}/4</span>
      </div>
      <h1 className="text-[32px] font-semibold leading-tight tracking-tight">{STEP_TITLES[step]}</h1>
      <p className="mt-2 text-sm text-on-surface-variant">
        {step === 'start' ? 'Cukup email dan tanggal lahir untuk mulai. Akun ini milikmu sendiri.' : step === 'verify' ? <>Kami kirim 6 digit kode ke <span className="font-medium text-on-surface">{email}</span>.</> : step === 'password' ? 'Pakai password yang gampang kamu ingat, susah ditebak orang lain.' : 'Terakhir: pilih username, tulis sedikit tentang dirimu, dan pilih topik yang kamu suka.'}
      </p>

      {error ? <div className="mt-4"><InlineMessage tone="error">{error}</InlineMessage></div> : null}

      {step === 'start' ? (
        <form onSubmit={start} className="mt-7 flex flex-col gap-4" noValidate>
          <label htmlFor="su-email">
            <span className="field-label">Email</span>
            <input id="su-email" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" className="field !h-12 !rounded-2xl" placeholder="nama@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          </label>
          <label htmlFor="su-birth">
            <span className="field-label">Tanggal lahir</span>
            <input id="su-birth" type="date" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} className="field !h-12 !rounded-2xl" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
            <span className="mt-1.5 block px-0.5 text-xs text-on-surface-variant">Buat kami pastikan kamu cukup umur. Tanggal lahirmu tidak ditampilkan publik.</span>
          </label>
          <button type="submit" className="btn btn-filled btn-lg btn-block mt-2" disabled={busy}>{busy ? <Spinner size={18} /> : null} Lanjut</button>
          <p className="text-center text-xs text-on-surface-variant">Dengan mendaftar, kamu setuju dengan ketentuan penggunaan dan kebijakan privasi Peace.</p>
        </form>
      ) : null}

      {step === 'verify' ? (
        <form onSubmit={verify} className="mt-7 flex flex-col gap-4" noValidate>
          {devCode ? <InlineMessage tone="info">Mode pengembangan lokal: kode verifikasi kamu <span className="font-mono text-base font-bold tracking-widest">{devCode}</span></InlineMessage> : null}
          <label htmlFor="su-code">
            <span className="field-label">Kode verifikasi</span>
            <input id="su-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} className="field !h-14 !rounded-2xl text-center !text-2xl font-semibold tracking-[0.4em]"
              placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoFocus />
          </label>
          <button type="submit" className="btn btn-filled btn-lg btn-block" disabled={busy || code.length < 6}>{busy ? <Spinner size={18} /> : null} Verifikasi</button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" className="btn btn-text btn-sm !px-2" onClick={() => { setStep('start'); setError(null); setCode(''); }}>Ganti email</button>
            <button type="button" className="btn btn-text btn-sm !px-2" onClick={() => void resend()} disabled={busy || resendLeft > 0}>
              {resendLeft > 0 ? `Kirim ulang dalam ${resendLeft} dtk` : 'Kirim ulang kode'}
            </button>
          </div>
        </form>
      ) : null}

      {step === 'password' ? (
        <form onSubmit={savePassword} className="mt-7 flex flex-col gap-4" noValidate>
          <label htmlFor="su-pw">
            <span className="field-label">Password</span>
            <span className="relative block">
              <input id="su-pw" type={showPw ? 'text' : 'password'} autoComplete="new-password" className="field !h-12 !rounded-2xl !pr-12" placeholder="Minimal 8 karakter" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
              <button type="button" className="icon-btn absolute right-1 top-1/2 -translate-y-1/2" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? 'Sembunyikan password' : 'Tampilkan password'}><Icon name="eye" size={18} /></button>
            </span>
          </label>
          {password ? (
            <div>
              <div className="flex gap-1.5">
                {[1, 2, 3].map((n) => <span key={n} className={cn('h-1.5 flex-1 rounded-full', n <= score.score ? (score.score === 1 ? 'bg-error' : score.score === 2 ? 'bg-tertiary' : 'bg-primary') : 'bg-surface-container-highest')} />)}
              </div>
              <p className="mt-1.5 text-xs text-on-surface-variant">{score.hint}</p>
            </div>
          ) : null}
          <label htmlFor="su-pw2">
            <span className="field-label">Ulangi password</span>
            <input id="su-pw2" type={showPw ? 'text' : 'password'} autoComplete="new-password" className="field !h-12 !rounded-2xl" placeholder="Ketik lagi password-nya" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </label>
          {confirm && confirm !== password ? <p className="text-xs text-error">Belum sama dengan password di atas.</p> : null}
          <button type="submit" className="btn btn-filled btn-lg btn-block mt-1" disabled={busy}>{busy ? <Spinner size={18} /> : null} Simpan &amp; lanjut</button>
        </form>
      ) : null}

      {step === 'profile' ? (
        <form onSubmit={finish} className="mt-7 flex flex-col gap-4" noValidate>
          <label htmlFor="su-uname">
            <span className="field-label">Username</span>
            <span className="relative block">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant">@</span>
              <input id="su-uname" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={15} className="field !h-12 !rounded-2xl !pl-8" placeholder="namakamu" value={username}
                onChange={(e) => { setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '')); setError(null); }} autoFocus />
              <span className="absolute right-3 top-1/2 -translate-y-1/2">{uname.state === 'checking' ? <Spinner size={16} /> : uname.state === 'ok' ? <Icon name="check" size={18} className="text-primary" /> : uname.state === 'taken' || uname.state === 'invalid' ? <Icon name="x" size={18} className="text-error" /> : null}</span>
            </span>
            {uname.state === 'ok' ? <span className="mt-1.5 block px-0.5 text-xs font-medium text-primary">@{debouncedUsername} tersedia.</span> : null}
            {uname.state === 'taken' || uname.state === 'invalid' ? (
              <span className="mt-1.5 block px-0.5 text-xs text-error">
                {uname.message}
                {uname.suggestions?.length ? (
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    {uname.suggestions.slice(0, 4).map((s) => (
                      <button key={s} type="button" className="chip !h-7" onClick={() => { setUsername(s); lastChecked.current = ''; }}>@{s}</button>
                    ))}
                  </span>
                ) : null}
              </span>
            ) : null}
          </label>
          <label htmlFor="su-name">
            <span className="field-label">Nama tampilan</span>
            <input id="su-name" autoComplete="name" maxLength={50} className="field !h-12 !rounded-2xl" placeholder="Mau dipanggil apa?" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
          </label>
          <label htmlFor="su-bio">
            <span className="field-label">Bio <span className="font-normal opacity-70">(opsional)</span></span>
            <textarea id="su-bio" rows={2} maxLength={160} className="field !rounded-2xl" placeholder="Satu dua kalimat tentang kamu" value={bio} onChange={(e) => setBio(e.target.value)} />
            <span className="mt-1 block text-right text-[11px] text-on-surface-variant">{bio.length}/160</span>
          </label>
          <fieldset>
            <legend className="field-label">Topik yang kamu suka <span className="font-normal opacity-70">(pilih beberapa)</span></legend>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map((t) => (
                <button key={t} type="button" aria-pressed={interests.includes(t)} onClick={() => toggleInterest(t)} className={cn('chip', interests.includes(t) && 'chip-active')}>
                  {interests.includes(t) ? <Icon name="check" size={14} /> : null}{TOPIC_LABEL[t] ?? t}
                </button>
              ))}
            </div>
          </fieldset>
          {people.length > 0 ? (
            <fieldset>
              <legend className="field-label">Mulai dengan mengikuti beberapa orang</legend>
              <div className="scrollbar-thin max-h-64 overflow-y-auto rounded-2xl border border-outline-variant/60">
                {people.map((p) => {
                  const on = follows.has(p.username);
                  return (
                    <button key={p.id} type="button" aria-pressed={on} onClick={() => toggleFollow(p.username)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-on-surface/[0.04]">
                      <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-md border-2', on ? 'border-primary bg-primary text-on-primary' : 'border-outline')}>{on ? <Icon name="check" size={14} strokeWidth={2.6} /> : null}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{p.display_name}</span>
                        <span className="block truncate text-xs text-on-surface-variant">@{p.username}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}
          <button type="submit" className="btn btn-filled btn-lg btn-block" disabled={busy || uname.state !== 'ok' || !displayName.trim()}>{busy ? <Spinner size={18} /> : null} Masuk ke Peace</button>
        </form>
      ) : null}

      {step === 'start' ? (
        <p className="mt-8 text-center text-sm text-on-surface-variant">Sudah punya akun? <Link href="/login" className="font-semibold text-primary hover:underline">Masuk</Link></p>
      ) : null}
    </div>
  );
}
