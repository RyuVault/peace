import { z } from 'zod';
import { json, noContent, readJson, route } from '@/lib/http';
import { requireAdmin } from '@/lib/session';
import { adminSetSuspended } from '@/lib/services/misc';

const body = z.object({ reason: z.string().min(1).max(300) });

export const POST = route<{ params: Promise<{ username: string }> }>(async (req, ctx) => {
  await requireAdmin();
  const { username } = await ctx.params;
  const input = await readJson(req, body);
  await adminSetSuspended(username, true, input.reason);
  return json({ suspended: true });
});

export const DELETE = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  await requireAdmin();
  const { username } = await ctx.params;
  await adminSetSuspended(username, false);
  return noContent();
});
