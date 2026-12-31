import type { Metadata } from 'next';
import { HashtagClient } from './hashtag-client';

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  return { title: `#${decodeURIComponent(tag)}` };
}

export default async function HashtagPage({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  return <HashtagClient tag={decodeURIComponent(tag)} />;
}
