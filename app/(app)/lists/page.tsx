import type { Metadata } from 'next';
import { ListsClient } from './lists-client';

export const metadata: Metadata = { title: 'List' };

export default function ListsPage() {
  return <ListsClient />;
}
