import type { Metadata } from 'next';
import { ListDetailClient } from './list-detail-client';

export const metadata: Metadata = { title: 'List' };

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ListDetailClient id={id} />;
}
