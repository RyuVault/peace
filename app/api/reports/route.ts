import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { createReport } from '@/lib/services/misc';

const body = z.object({ target_type: z.enum(['post', 'user', 'message']), target_id: z.string().uuid(), reason: z.string().min(1).max(60), note: z.string().max(500).optional() });

export const POST = route(async (req) => {
  const auth = await requireAuth();
  await enforceRate(`report:${auth.profile.id}`, 20, 3600);
  const input = await readJson(req, body);
  return json(await createReport(auth.profile.id, input), { status: 201 });
});
