import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { signupComplete } from '@/lib/services/account';

const body = z.object({
  username: z.string().min(1).max(30),
  display_name: z.string().min(1).max(80),
  bio: z.string().max(200).optional(),
  avatar_asset_id: z.string().uuid().nullable().optional(),
  interests: z.array(z.string()).max(12).optional(),
  follow_usernames: z.array(z.string()).max(30).optional(),
});

export const POST = route(async (req) => {
  const auth = await requireAuth({ requireProfile: false });
  const input = await readJson(req, body);
  const res = await signupComplete(auth.authUser.id, input);
  return json(res, { status: 201 });
});
