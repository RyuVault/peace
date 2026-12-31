import { z } from 'zod';
import { json, noContent, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { removePushSubscription, savePushSubscription } from '@/lib/services/misc';

const body = z.object({ endpoint: z.string().min(8).max(2048), keys: z.object({ p256dh: z.string().min(1).max(500), auth: z.string().min(1).max(200) }) });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  return json(await savePushSubscription(auth.profile.id, input, req.headers.get('user-agent')), { status: 201 });
});

export const DELETE = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, z.object({ endpoint: z.string().min(8).max(2048) }));
  await removePushSubscription(auth.profile.id, input.endpoint);
  return noContent();
});
