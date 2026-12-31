import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Masuk' };

export default async function LoginPage() {
  const auth = await getAuth();
  if (auth?.profile?.onboarded_at) redirect('/');
  if (auth && auth.profile && !auth.profile.onboarded_at) redirect('/signup');
  return <LoginForm />;
}
