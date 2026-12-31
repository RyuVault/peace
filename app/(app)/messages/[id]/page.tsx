import type { Metadata } from 'next';
import { ConversationClient } from './conversation-client';

export const metadata: Metadata = { title: 'Percakapan' };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ConversationClient id={id} />;
}
