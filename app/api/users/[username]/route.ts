import { json, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { getProfileView } from '@/lib/services/users';

export const GET = route<{ params: Promise<{ username: string }> }>(async (_req, ctx) => {
  const { username } = await ctx.params;
  const auth = await getAuth();
  return json(await getProfileView(username, auth?.profile?.id ?? null));
});
