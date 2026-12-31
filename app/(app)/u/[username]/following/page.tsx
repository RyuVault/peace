import type { Metadata } from 'next';
import { FollowListClient } from '../follow-list-client';

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  return { title: `Mengikuti @${decodeURIComponent(username)}` };
}

export default async function FollowingPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  return <FollowListClient username={decodeURIComponent(username)} kind="following" />;
}
