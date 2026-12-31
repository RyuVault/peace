import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/session';
import { AppShell } from '@/components/app-shell';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const auth = await getAuth();
  if (!auth) redirect('/login');
  const p = auth.profile;
  if (!p || p.deactivated_at) redirect('/reactivate');
  if (!p.username || !p.onboarded_at) redirect('/signup');
  if (p.is_suspended) redirect('/suspended');
  return <AppShell>{children}</AppShell>;
}
