import type { Metadata } from 'next';
import { DraftsClient } from './drafts-client';

export const metadata: Metadata = { title: 'Draf' };

export default function DraftsPage() {
  return <DraftsClient />;
}
