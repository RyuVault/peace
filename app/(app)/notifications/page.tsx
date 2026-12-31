import type { Metadata } from 'next';
import { NotificationsClient } from './notifications-client';

export const metadata: Metadata = { title: 'Notifikasi' };

export default function NotificationsPage() {
  return <NotificationsClient />;
}
