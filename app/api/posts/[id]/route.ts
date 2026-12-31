import { z } from 'zod';
import { json, noContent, readJson, route } from '@/lib/http';
import { getAuth, requireAuth } from '@/lib/session';
import { deletePost, editPost, getPostById } from '@/lib/services/posts';
import { getViewerPostState } from '@/lib/services/misc';

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  const viewerId = auth?.profile?.id ?? null;
  const post = await getPostById(id, viewerId);
  return json({ post, viewer_state: await getViewerPostState(id, viewerId) });
});

const patchBody = z.object({ body: z.string().max(5000) });

export const PATCH = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  const input = await readJson(req, patchBody);
  return json(await editPost(auth.profile.id, id, input.body));
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  await deletePost(auth.profile.id, id);
  return noContent();
});
