import { z } from 'zod';
import { json, noContent, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { muteUser, unmuteUser } from '@/lib/services/users';

const body = z.object({ duration_minutes: z.number().int().min(1).max(60 * 24 * 365).nullable().optional(), mute_notifications: z.boolean().optional() });

export const POST = route<{ params: Promise<{ username: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  const raw = await req.text();
  const input = raw ? body.parse(JSON.parse(raw)) : {};
  const res = await muteUser(auth.profile.id, username, input.duration_minutes ?? null, input.mute_notifications ?? true);
  return json({ muted: true, muted_until: res.muted_until });
});

export const DELETE = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { username } = await ctx.params;
  await unmuteUser(auth.profile.id, username);
  return noContent();
});
