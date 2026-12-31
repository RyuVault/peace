import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { getNotificationSettings, updateNotificationSettings } from '@/lib/services/notifications';

const body = z.object({
  push_enabled: z.boolean().optional(), likes: z.boolean().optional(), replies: z.boolean().optional(), reposts: z.boolean().optional(),
  quotes: z.boolean().optional(), mentions: z.boolean().optional(), follows: z.boolean().optional(), dms: z.boolean().optional(), email_digest: z.boolean().optional(),
});

export const GET = route(async () => {
  const auth = await requireAuth();
  return json({ settings: await getNotificationSettings(auth.profile.id) });
});

export const PATCH = route(async (req) => {
  const auth = await requireAuth();
  const patch = await readJson(req, body);
  return json({ settings: await updateNotificationSettings(auth.profile.id, patch) });
});
