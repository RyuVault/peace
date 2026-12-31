import { z } from 'zod';
import { json, noContent, pageLimit, readJson, route } from '@/lib/http';
import { requireAuth, getAuth } from '@/lib/session';
import { deleteList, getList, updateList } from '@/lib/services/misc';

const body = z.object({ name: z.string().min(1).max(50).optional(), description: z.string().max(160).optional(), is_private: z.boolean().optional() });

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  return json(await getList(id, auth?.profile?.id ?? null, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  return json({ list: await updateList(id, auth.profile.id, input) });
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await deleteList(id, auth.profile.id);
  return noContent();
});
