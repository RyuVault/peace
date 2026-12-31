import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { markConversationRead } from '@/lib/services/dm';

const body = z.object({ last_message_id: z.string().uuid() });

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  return json(await markConversationRead(id, auth.profile.id, input.last_message_id));
});
