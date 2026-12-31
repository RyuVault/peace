import type { Metadata } from 'next';
import { BookmarksClient } from './bookmarks-client';

export const metadata: Metadata = { title: 'Markah' };

export default function BookmarksPage() {
  return <BookmarksClient />;
}
