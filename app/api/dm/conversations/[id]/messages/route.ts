import { z } from 'zod';
import { json, pageLimit, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { listMessages, sendMessage } from '@/lib/services/dm';
import { enforceRate } from '@/lib/rate-limit';

const body = z.object({ body: z.string().max(2000).default(''), client_nonce: z.string().max(80).nullable().optional(), media_asset_id: z.string().uuid().nullable().optional() });

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  return json(await listMessages(id, auth.profile.id, { before: sp.get('before'), after: sp.get('after'), limit: pageLimit(sp.get('limit'), 30, 50) }));
});

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await enforceRate(`dm_send:${auth.profile.id}`, 60, 60);
  const input = await readJson(req, body);
  const res = await sendMessage(id, auth.profile.id, input);
  return json(res, { status: res.duplicate ? 200 : 201 });
});
