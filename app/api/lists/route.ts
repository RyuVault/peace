import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { createList, listLists } from '@/lib/services/misc';
import { enforceRate } from '@/lib/rate-limit';

const body = z.object({ name: z.string().min(1).max(50), description: z.string().max(160).optional(), is_private: z.boolean().optional() });

export const GET = route(async () => {
  const auth = await requireAuth();
  return json({ items: await listLists(auth.profile.id) });
});

export const POST = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`list_new:${auth.profile.id}`, 20, 3600);
  const input = await readJson(req, body);
  return json({ list: await createList(auth.profile.id, input) }, { status: 201 });
});
