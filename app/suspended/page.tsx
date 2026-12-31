import type { Metadata } from 'next';
import { SuspendedActions } from './actions';

export const metadata: Metadata = { title: 'Akun ditangguhkan' };

export default function SuspendedPage() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 py-20 text-center">
      <span className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-error-container text-on-error-container">
        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M6 6l12 12" /></svg>
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">Akunmu sedang ditangguhkan</h1>
      <p className="mt-2 text-sm text-on-surface-variant">Sementara ini kamu belum bisa memposting, membalas, atau mengirim pesan. Kalau menurutmu ini keliru, hubungi tim Peace lewat halaman bantuan.</p>
      <SuspendedActions />
    </div>
  );
}
