import { NextResponse } from 'next/server';
import { route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { exportAccount } from '@/lib/services/account';

export const GET = route(async () => {
  const auth = await requireAuth();
  const data = await exportAccount(auth.profile.id);
  return new NextResponse(JSON.stringify(data, null, 2), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="peace-export-${auth.profile.username}.json"`,
      'Cache-Control': 'no-store',
    },
  });
});
