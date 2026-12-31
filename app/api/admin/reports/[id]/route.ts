import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAdmin } from '@/lib/session';
import { adminUpdateReport } from '@/lib/services/misc';

const body = z.object({ status: z.enum(['open', 'reviewing', 'actioned', 'dismissed']), action: z.enum(['soft_delete_post', 'suspend_user', 'none']).nullable().optional() });

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAdmin();
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  return json(await adminUpdateReport(auth.profile.id, id, { status: input.status, action: input.action ?? null }));
});
