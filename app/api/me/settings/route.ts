import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { updateSettings } from '@/lib/services/account';

const body = z.object({
  is_protected: z.boolean().optional(),
  dm_policy: z.enum(['everyone', 'followers', 'none']).optional(),
  discoverable_by_email: z.boolean().optional(),
  send_read_receipts: z.boolean().optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  seed_color: z.enum(['jade', 'clay', 'amber', 'plum', 'slate']).optional(),
  locale: z.enum(['en', 'id']).optional(),
  text_scale: z.number().int().min(85).max(150).optional(),
});

export const PATCH = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  return json(await updateSettings(auth.profile.id, input));
});
