import type { Metadata } from 'next';
import { HomeFeed } from './home-feed';

export const metadata: Metadata = { title: 'Beranda' };

export default function HomePage() {
  return <HomeFeed />;
}
