import { z } from 'zod';
import { json, pageLimit, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { createOrGetConversation, listConversations } from '@/lib/services/dm';
import { enforceRate } from '@/lib/rate-limit';

const body = z.object({ usernames: z.array(z.string().min(1)).min(1).max(10) });

export const GET = route(async (req) => {
  const auth = await requireAuth();
  const tab = req.nextUrl.searchParams.get('tab') === 'requests' ? 'requests' : 'inbox';
  return json(await listConversations(auth.profile.id, tab, req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});

export const POST = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`dm_new:${auth.profile.id}`, 30, 600);
  const input = await readJson(req, body);
  return json(await createOrGetConversation(auth.profile.id, input.usernames), { status: 201 });
});
