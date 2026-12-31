import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { getMe, updateMe } from '@/lib/services/account';
import { enforceRate } from '@/lib/rate-limit';

export const GET = route(async () => {
  const auth = await requireAuth();
  return json(await getMe(auth.profile.id));
});

const patchBody = z.object({
  display_name: z.string().min(1).max(80).optional(),
  bio: z.string().max(300).optional(),
  location: z.string().max(60).nullable().optional(),
  website: z.string().max(200).nullable().optional(),
  birth_date: z.string().nullable().optional(),
  avatar_asset_id: z.string().uuid().nullable().optional(),
  cover_asset_id: z.string().uuid().nullable().optional(),
});

export const PATCH = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`me_patch:${auth.profile.id}`, 60, 3600);
  const input = await readJson(req, patchBody);
  return json(await updateMe(auth.profile.id, input));
});
