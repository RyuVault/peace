import type { Metadata } from 'next';
import { ReactivateForm } from './reactivate-form';

export const metadata: Metadata = { title: 'Aktifkan kembali akun' };

export default function ReactivatePage() {
  return <ReactivateForm />;
}
