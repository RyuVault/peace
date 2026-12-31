import Link from 'next/link';
import type { ReactNode } from 'react';
import { APP_TAGLINE } from '@/lib/constants';

const POINTS: { title: string; text: string }[] = [
  { title: 'Tenang dipandang', text: 'Warna Material You, sudut lembut, dan tipografi yang enak dibaca lama-lama.' },
  { title: 'Tulis dengan ringan', text: 'Post, utas, polling, kutipan, dan gambar — semua dalam satu composer.' },
  { title: 'Ruang balasanmu', text: 'DM, daftar, bookmark, dan notifikasi yang dikelompokkan dengan rapi.' },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-surface lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <aside className="relative hidden overflow-hidden bg-primary-container p-10 text-on-primary-container lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-tertiary-container/70 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-secondary-container/70 blur-3xl" />
        <Link href="/" className="relative flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-primary text-on-primary">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-5 4v-4H6a2 2 0 0 1-2-2z" />
              <path d="M8 9.5h8M8 13h5" />
            </svg>
          </span>
          <span className="text-2xl font-semibold tracking-tight">Peace</span>
        </Link>
        <div className="relative max-w-md">
          <h2 className="text-[40px] font-semibold leading-[1.1] tracking-tight">Obrolan ringan,<br />ruang yang tenang.</h2>
          <p className="mt-4 text-base opacity-80">{APP_TAGLINE} Tempat berbagi cerita, berita, dan hal kecil yang bikin harimu jalan.</p>
          <ul className="mt-10 space-y-5">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>
                  <span className="block font-semibold">{p.title}</span>
                  <span className="block text-sm opacity-80">{p.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs opacity-70">© {new Date().getFullYear()} Peace · Dibangun dengan Material You</p>
      </aside>
      <main className="flex min-h-dvh flex-col px-5 pb-10 pt-6 sm:px-10 lg:px-16">
        <Link href="/" className="mb-6 flex w-fit items-center gap-2.5 lg:hidden">
          <span className="flex h-10 w-10 items-center justify-center rounded-[14px] bg-primary text-on-primary">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H10l-5 4v-4H6a2 2 0 0 1-2-2z" />
              <path d="M8 9.5h8M8 13h5" />
            </svg>
          </span>
          <span className="text-xl font-semibold tracking-tight">Peace</span>
        </Link>
        <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center py-4">{children}</div>
      </main>
    </div>
  );
}
