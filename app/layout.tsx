import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import { getAuth } from '@/lib/session';
import { sessionUser } from '@/lib/services/account';
import { AppProviders, type SeedName, type ThemeMode } from '@/components/providers';
import type { SessionInfo } from '@/lib/client/types';
import { APP_NAME, APP_TAGLINE } from '@/lib/constants';

export const metadata: Metadata = {
  title: { default: `${APP_NAME} — ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: APP_TAGLINE,
  applicationName: APP_NAME,
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg', apple: '/icon.svg' },
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: 'default' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5fbf7' },
    { media: '(prefers-color-scheme: dark)', color: '#101412' },
  ],
};

// Dijalankan sebelum paint supaya tema/seed/skala teks dari perangkat tidak berkedip.
const THEME_BOOT = `(function(){try{var ui=JSON.parse(localStorage.getItem('peace.ui')||'{}');var mq=window.matchMedia('(prefers-color-scheme: dark)').matches;var mode=ui.mode||'system';var theme=mode==='system'?(mq?'dark':'light'):mode;var seed=ui.seed||'jade';var scale=typeof ui.scale==='number'?ui.scale:100;var el=document.documentElement;el.dataset.theme=theme;el.dataset.seed=seed;el.style.setProperty('--text-scale',scale+'%');el.style.colorScheme=theme;}catch(e){}})();`;

const SEEDS: SeedName[] = ['jade', 'clay', 'amber', 'plum', 'slate'];
const MODES: ThemeMode[] = ['system', 'light', 'dark'];

export default async function RootLayout({ children }: { children: ReactNode }) {
  const auth = await getAuth();
  let session: SessionInfo | null = null;
  let initialTheme: { mode: ThemeMode; seed: SeedName; scale: number } = { mode: 'system', seed: 'jade', scale: 100 };
  if (auth) {
    const u = await sessionUser(auth.authUser.id);
    if (u?.username) {
      session = { id: u.id, username: u.username, display_name: u.display_name, avatar_url: u.avatar_url, role: (u.role as SessionInfo['role']) || 'user' };
    }
    const p = auth.profile;
    if (p) {
      initialTheme = {
        mode: (MODES as string[]).includes(p.theme) ? (p.theme as ThemeMode) : 'system',
        seed: (SEEDS as string[]).includes(p.seed_color) ? (p.seed_color as SeedName) : 'jade',
        scale: Math.min(140, Math.max(85, p.text_scale || 100)),
      };
    }
  }
  return (
    <html lang="id" data-theme={initialTheme.mode === 'dark' ? 'dark' : 'light'} data-seed={initialTheme.seed} style={{ ['--text-scale' as string]: `${initialTheme.scale}%` }} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>
        <a href="#konten" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[200] focus:rounded-full focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary">Lewati ke konten</a>
        <AppProviders session={session} initialTheme={initialTheme}>{children}</AppProviders>
      </body>
    </html>
  );
}
