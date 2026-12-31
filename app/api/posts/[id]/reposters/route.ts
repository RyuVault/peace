import { getAuth } from '@/lib/session';
import { route, json, pageLimit } from '@/lib/http';
import { listEngagers } from '@/lib/services/misc';

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  return json(await listEngagers(id, 'reposts', auth?.profile?.id ?? null, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
