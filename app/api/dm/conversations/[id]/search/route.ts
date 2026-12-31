import { json, pageLimit, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { searchMessages } from '@/lib/services/dm';

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  return json(await searchMessages(id, auth.profile.id, req.nextUrl.searchParams.get('q') || '', req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'), 30, 50)));
});
