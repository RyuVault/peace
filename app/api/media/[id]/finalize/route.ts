import { json, route, E } from '@/lib/http';
import { requireAuth, isUuid } from '@/lib/session';
import { enforceRate } from '@/lib/rate-limit';
import { one, q } from '@/lib/db';
import { finalizeLocalVideo, processLocalImage, type MediaAssetRow } from '@/lib/services/media';

// Dua mode:
//  - multipart/form-data (mode lokal): file ikut diunggah, langsung diproses → ready.
//  - application/json (mode R2/Stream): tandai selesai, tunggu webhook / status ready.
export const POST = route<{ params: Promise<{ id: string }> }>(async (req, ctx) => {
  const auth = await requireAuth();
  const { id } = await ctx.params;
  if (!isUuid(id)) throw E.notFound();
  await enforceRate(`media_fin:${auth.profile.id}`, 120, 600);
  const asset = await one<MediaAssetRow>('select * from public.media_assets where id = $1 and owner_id = $2 and deleted_at is null', [id, auth.profile.id]);
  if (!asset) throw E.notFound('Media tidak ditemukan.');
  const ct = req.headers.get('content-type') || '';
  if (ct.includes('multipart/form-data')) {
    if (asset.status === 'ready') return json({ status: 'ready', asset_id: asset.id });
    const form = await req.formData();
    const file = form.get('file');
    if (!(file instanceof File)) throw E.bad('File belum dilampirkan.');
    const buf = Buffer.from(await file.arrayBuffer());
    if (asset.kind === 'image') await processLocalImage(asset, buf);
    else await finalizeLocalVideo(asset, buf);
    return json({ status: 'ready', asset_id: asset.id });
  }
  if (asset.status === 'ready') return json({ status: 'ready', asset_id: asset.id });
  // JSON: hanya sah untuk aset yang sudah diunggah ke R2/Stream.
  if (!asset.storage_key || asset.storage_key === 'pending') throw E.bad('Media belum diunggah.');
  if (asset.kind === 'image') {
    await q(`update public.media_assets set status = 'ready', ready_at = now(), variants = $1::jsonb where id = $2`, [JSON.stringify({ orig: asset.storage_key }), asset.id]);
    return json({ status: 'ready', asset_id: asset.id });
  }
  if (asset.stream_uid) {
    await q(`update public.media_assets set status = 'processing' where id = $1`, [asset.id]);
  }
  return json({ status: 'processing', asset_id: asset.id });
});
