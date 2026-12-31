import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { getInterests, setInterests } from '@/lib/services/account';

const body = z.object({ topics: z.array(z.string()).max(30) });

export const GET = route(async () => {
  const auth = await requireAuth();
  return json(await getInterests(auth.profile.id));
});

export const PUT = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  return json(await setInterests(auth.profile.id, input.topics));
});
