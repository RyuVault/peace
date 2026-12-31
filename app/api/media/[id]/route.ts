import { json, noContent, route, E } from '@/lib/http';
import { requireAuth, isUuid } from '@/lib/session';
import { one, q } from '@/lib/db';
import { assetUrls, type MediaAssetRow } from '@/lib/services/media';

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  if (!isUuid(id)) throw E.notFound();
  const a = await one<MediaAssetRow>('select * from public.media_assets where id = $1 and owner_id = $2 and deleted_at is null', [id, auth.profile.id]);
  if (!a) throw E.notFound('Media tidak ditemukan.');
  return json({ id: a.id, kind: a.kind, status: a.status, urls: assetUrls(a), width: a.width, height: a.height, blur_hash: a.blur_hash, failure_reason: a.failure_reason });
});

export const DELETE = route<{ params: Promise<{ id: string }> }>(async (_req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  if (!isUuid(id)) throw E.notFound();
  const a = await one<MediaAssetRow>('select * from public.media_assets where id = $1 and owner_id = $2 and deleted_at is null', [id, auth.profile.id]);
  if (!a) throw E.notFound('Media tidak ditemukan.');
  const used = await one(
    `select 1 from public.post_media where media_id = $1
     union all select 1 from public.direct_messages where media_asset_id = $1
     union all select 1 from public.profiles where avatar_asset_id = $1 or cover_asset_id = $1 limit 1`, [id]);
  if (used) throw E.conflict('media_in_use', 'Media sudah dipakai dan tidak bisa dibuang.');
  await q('update public.media_assets set deleted_at = now() where id = $1', [id]);
  return noContent();
});
