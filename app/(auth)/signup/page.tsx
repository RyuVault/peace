import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getAuth } from '@/lib/session';
import { SignupWizard } from './signup-wizard';

export const metadata: Metadata = { title: 'Daftar' };

export default async function SignupPage() {
  const auth = await getAuth();
  if (auth?.profile?.onboarded_at) redirect('/');
  return <SignupWizard />;
}
