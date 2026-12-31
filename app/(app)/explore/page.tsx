import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ExploreClient } from './explore-client';

export const metadata: Metadata = { title: 'Jelajah' };

export default function ExplorePage() {
  return (
    <Suspense fallback={null}>
      <ExploreClient />
    </Suspense>
  );
}
