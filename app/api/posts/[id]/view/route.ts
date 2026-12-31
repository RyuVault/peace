import { noContent, route } from '@/lib/http';
import { getAuth } from '@/lib/session';
import { recordView } from '@/lib/services/posts';
import { sha256 } from '@/lib/token';
import { clientIp } from '@/lib/http';

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const { id } = await ctx.params;
  const auth = await getAuth();
  const key = auth?.profile?.id ? `u:${auth.profile.id}` : `ip:${sha256(clientIp(req) + (req.headers.get('user-agent') || '')).slice(0, 24)}`;
  await recordView(id, key);
  return noContent();
});
