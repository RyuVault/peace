import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { markNotificationsRead } from '@/lib/services/notifications';

const body = z.object({ up_to_id: z.string().uuid().optional() });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  const raw = await req.text();
  const input = raw ? body.parse(JSON.parse(raw)) : {};
  const updated = await markNotificationsRead(auth.profile.id, input.up_to_id ?? null);
  return json({ updated });
});
