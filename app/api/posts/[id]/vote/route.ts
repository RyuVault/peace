import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { votePoll } from '@/lib/services/posts';
import { getPostById } from '@/lib/services/posts';

const body = z.object({ option_id: z.string().uuid() });

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  const poll = await votePoll(id, input.option_id, auth.profile.id);
  const post = await getPostById(id, auth.profile.id);
  return json({ poll: poll ?? post.poll });
});
