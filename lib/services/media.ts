import { createHmac, createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, stat, unlink, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { one, q, many } from '../db';
import { env } from '../env';
import { ApiError, E } from '../http';

export const UPLOAD_DIR = path.resolve(process.env.LOCAL_UPLOAD_DIR || path.join(process.cwd(), '.data', 'uploads'));
export const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const VIDEO_MIME = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
export const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

// URL publik untuk sebuah storage_key. Mode lokal: dilayani route app/media/[...path].
export function mediaUrl(key: string | null | undefined): string | null {
  if (!key) return null;
  if (env.r2Enabled && env.r2.publicUrl) return `${env.r2.publicUrl}/${key}`;
  return `/media/${key}`;
}

export function safeUploadPath(key: string): string | null {
  if (!/^[a-zA-Z0-9._\-/]+$/.test(key) || key.includes('..') || key.startsWith('/')) return null;
  const full = path.resolve(UPLOAD_DIR, key);
  if (!full.startsWith(UPLOAD_DIR + path.sep)) return null;
  return full;
}

export async function writeUpload(key: string, data: Buffer): Promise<void> {
  const full = safeUploadPath(key);
  if (!full) throw new Error('invalid storage key');
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
}

export async function readUpload(key: string): Promise<{ data: Buffer; size: number } | null> {
  const full = safeUploadPath(key);
  if (!full) return null;
  try {
    const st = await stat(full);
    if (!st.isFile()) return null;
    return { data: await readFile(full), size: st.size };
  } catch {
    return null;
  }
}

export async function deleteUpload(key: string | null | undefined): Promise<void> {
  if (!key) return;
  const full = safeUploadPath(key);
  if (full) await unlink(full).catch(() => undefined);
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

// ── AWS SigV4 presign PUT untuk Cloudflare R2 (tanpa SDK) ──────────────
function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

export function presignR2Put(key: string, contentType: string, expiresSec = 900): { url: string; headers: Record<string, string> } {
  const { accountId, accessKeyId, secretAccessKey, bucket } = env.r2;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalUri = '/' + [bucket, ...key.split('/')].map((p) => encodeURIComponent(p)).join('/');
  const params = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresSec),
    'X-Amz-SignedHeaders': 'host',
  });
  const canonicalQuery = [...params.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const canonicalRequest = ['PUT', canonicalUri, canonicalQuery, `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac('AWS4' + secretAccessKey, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  return {
    url: `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`,
    headers: { 'Content-Type': contentType },
  };
}

// ── Serialisasi asset ───────────────────────────────────────────────────
export interface MediaAssetRow {
  id: string; owner_id: string; kind: 'image' | 'video'; provider: 'r2' | 'stream'; status: 'uploading' | 'processing' | 'ready' | 'failed';
  storage_key: string | null; stream_uid: string | null; mime_type: string; size_bytes: number; width: number | null; height: number | null;
  duration_ms: number | null; thumb_key: string | null; blur_hash: string | null; variants: Record<string, string> | null; failure_reason: string | null;
  created_at: string; ready_at: string | null; deleted_at: string | null;
}

export function assetUrls(a: Pick<MediaAssetRow, 'kind' | 'storage_key' | 'thumb_key' | 'variants'>): { url: string | null; thumb: string | null; orig: string | null; feed: string | null } {
  const v = a.variants || {};
  const orig = mediaUrl(v.orig || a.storage_key);
  const feed = mediaUrl(v.feed || v.orig || a.storage_key);
  const thumb = mediaUrl(v.thumb || a.thumb_key || a.storage_key);
  return { url: a.kind === 'video' ? orig : feed, thumb, orig, feed };
}

export interface UploadTicket { assetId: string; uploadUrl: string; headers: Record<string, string>; expiresAt: string; streamUid: string | null; mode: 'local' | 'r2' | 'stream' }

export async function createImageTicket(ownerId: string, mime: string, size: number): Promise<UploadTicket> {
  if (!(IMAGE_MIME as readonly string[]).includes(mime)) throw E.bad('Format gambar harus JPEG, PNG, atau WebP.');
  if (!Number.isFinite(size) || size <= 0 || size > MAX_IMAGE_BYTES) throw E.bad('Ukuran gambar maksimal 20 MB.');
  const asset = await one<MediaAssetRow>(
    `insert into public.media_assets (owner_id, kind, provider, status, mime_type, size_bytes, storage_key) values ($1, 'image', 'r2', 'uploading', $2, $3, 'pending') returning *`,
    [ownerId, mime, Math.trunc(size)],
  );
  const key = `img/${ownerId}/${asset!.id}/orig`;
  await q(`update public.media_assets set storage_key = $1 where id = $2`, [key, asset!.id]);
  if (env.r2Enabled) {
    const signed = presignR2Put(key, mime, 900);
    return { assetId: asset!.id, uploadUrl: signed.url, headers: signed.headers, expiresAt: new Date(Date.now() + 900_000).toISOString(), streamUid: null, mode: 'r2' };
  }
  return { assetId: asset!.id, uploadUrl: `/api/media/${asset!.id}/finalize`, headers: { 'Content-Type': 'multipart/form-data' }, expiresAt: new Date(Date.now() + 900_000).toISOString(), streamUid: null, mode: 'local' };
}

export async function createVideoTicket(ownerId: string, mime: string, size: number, durationMs?: number): Promise<UploadTicket> {
  if (!(VIDEO_MIME as readonly string[]).includes(mime)) throw E.bad('Format video harus MP4, MOV, atau WebM.');
  if (!Number.isFinite(size) || size <= 0 || size > MAX_VIDEO_BYTES) throw E.bad('Ukuran video maksimal 100 MB.');
  const asset = await one<MediaAssetRow>(
    `insert into public.media_assets (owner_id, kind, provider, status, mime_type, size_bytes, duration_ms, storage_key) values ($1, 'video', 'stream', 'uploading', $2, $3, $4, 'pending') returning *`,
    [ownerId, mime, Math.trunc(size), durationMs && durationMs > 0 ? Math.trunc(durationMs) : null],
  );
  if (env.streamEnabled) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.stream.accountId}/stream?direct_user=true`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.stream.token}`, 'Tus-Resumable': '1.0.0', 'Upload-Length': String(Math.trunc(size)),
        'Upload-Metadata': `maxDurationSeconds ${Buffer.from(String(Math.ceil(600))).toString('base64')},name ${Buffer.from(asset!.id).toString('base64')}`,
      },
    });
    const location = res.headers.get('location');
    const uid = res.headers.get('stream-media-id');
    if (!res.ok || !location || !uid) {
      await q(`update public.media_assets set status = 'failed', failure_reason = $1 where id = $2`, [`stream_ticket_failed_${res.status}`, asset!.id]);
      throw new ApiError(502, 'stream_unavailable', 'Layanan video sedang tidak bisa dihubungi.');
    }
    await q(`update public.media_assets set stream_uid = $1, storage_key = $2 where id = $3`, [uid, `video/${ownerId}/${asset!.id}/orig`, asset!.id]);
    return { assetId: asset!.id, uploadUrl: location, headers: { 'Tus-Resumable': '1.0.0', Authorization: `Bearer ${env.stream.token}` }, expiresAt: new Date(Date.now() + 3_600_000).toISOString(), streamUid: uid, mode: 'stream' };
  }
  await q(`update public.media_assets set storage_key = $1 where id = $2`, [`video/${ownerId}/${asset!.id}/orig`, asset!.id]);
  return { assetId: asset!.id, uploadUrl: `/api/media/${asset!.id}/finalize`, headers: { 'Content-Type': 'multipart/form-data' }, expiresAt: new Date(Date.now() + 900_000).toISOString(), streamUid: null, mode: 'local' };
}

// Proses gambar lokal: strip metadata, batas 4096px, tiga varian + LQIP.
export async function processLocalImage(asset: MediaAssetRow, input: Buffer): Promise<void> {
  if (input.length > MAX_IMAGE_BYTES) throw E.bad('Ukuran gambar maksimal 20 MB.');
  let pipeline: sharp.Sharp;
  try {
    pipeline = sharp(input, { failOn: 'error', limitInputPixels: 4096 * 4096 * 4 }).rotate();
  } catch {
    throw E.bad('File gambar tidak bisa dibaca.');
  }
  const meta = await pipeline.metadata();
  if (!meta.width || !meta.height) throw E.bad('Dimensi gambar tidak terbaca.');
  const base = `img/${asset.owner_id}/${asset.id}`;
  const fit = (max: number) => ({ width: Math.min(meta.width!, max), height: Math.min(meta.height!, max), fit: 'inside' as const, withoutEnlargement: true });
  const fmt = meta.format === 'png' ? 'png' : 'webp';
  const encode = (p: sharp.Sharp) => (fmt === 'png' ? p.png({ compressionLevel: 9 }) : p.webp({ quality: 88 }));
  const orig = await encode(sharp(input, { limitInputPixels: 4096 * 4096 * 4 }).rotate().resize(fit(4096))).toBuffer({ resolveWithObject: true });
  const feed = await encode(sharp(input, { limitInputPixels: 4096 * 4096 * 4 }).rotate().resize(fit(1600))).toBuffer({ resolveWithObject: true });
  const thumb = await encode(sharp(input, { limitInputPixels: 4096 * 4096 * 4 }).rotate().resize(fit(480))).toBuffer();
  const lqip = await encode(sharp(input, { limitInputPixels: 4096 * 4096 * 4 }).rotate().resize(16, 16, { fit: 'inside' })).toBuffer();
  const origKey = `${base}/orig.${fmt}`;
  const feedKey = `${base}/feed.${fmt}`;
  const thumbKey = `${base}/thumb.${fmt}`;
  await writeUpload(origKey, orig.data);
  await writeUpload(feedKey, feed.data);
  await writeUpload(thumbKey, thumb);
  await writeUpload(`${base}/lqip.${fmt}`, lqip);
  await q(
    `update public.media_assets set status = 'ready', storage_key = $1, thumb_key = $2, width = $3, height = $4, mime_type = $5,
            variants = $6::jsonb, blur_hash = $7, size_bytes = $8, ready_at = now(), failure_reason = null where id = $9`,
    [origKey, thumbKey, orig.info.width, orig.info.height, fmt === 'png' ? 'image/png' : 'image/webp',
      JSON.stringify({ orig: origKey, feed: feedKey, thumb: thumbKey, lqip: `${base}/lqip.${fmt}` }), `data:image/${fmt};base64,${lqip.toString('base64')}`, orig.data.length, asset.id],
  );
}

export async function finalizeLocalVideo(asset: MediaAssetRow, input: Buffer): Promise<void> {
  if (input.length > MAX_VIDEO_BYTES) throw E.bad('Ukuran video maksimal 100 MB.');
  if (!(VIDEO_MIME as readonly string[]).includes(asset.mime_type)) throw E.bad('Format video tidak didukung.');
  const key = asset.storage_key && asset.storage_key !== 'pending' ? asset.storage_key : `video/${asset.owner_id}/${asset.id}/orig`;
  await writeUpload(key, input);
  await q(
    `update public.media_assets set status = 'ready', storage_key = $1, size_bytes = $2, variants = $3::jsonb, ready_at = now(), failure_reason = null where id = $4`,
    [key, input.length, JSON.stringify({ orig: key }), asset.id],
  );
}

// Webhook Cloudflare Stream → update asset.
export async function applyStreamWebhook(payload: { uid?: string; status?: { state?: string }; readyToStream?: boolean; duration?: number; thumbnail?: string; size?: number; error?: string }): Promise<boolean> {
  if (!payload.uid) return false;
  const asset = await one<MediaAssetRow>('select * from public.media_assets where stream_uid = $1', [payload.uid]);
  if (!asset) return false;
  if (payload.readyToStream || payload.status?.state === 'ready') {
    await q(
      `update public.media_assets set status = 'ready', ready_at = coalesce(ready_at, now()), duration_ms = coalesce($1, duration_ms), failure_reason = null where id = $2 and status <> 'ready'`,
      [payload.duration ? Math.round(payload.duration * 1000) : null, asset.id],
    );
  } else if (payload.status?.state === 'error' || payload.error) {
    await q(`update public.media_assets set status = 'failed', failure_reason = $1 where id = $2`, [String(payload.error || 'stream_error').slice(0, 200), asset.id]);
  }
  return true;
}

export function verifyStreamWebhook(rawBody: string, header: string | null, secret: string): boolean {
  if (!secret || !header) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(header.trim().toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Bersihkan file upload yang sudah tidak direferensikan (dipanggil cron prune).
export async function pruneOrphanUploads(keys: string[]): Promise<number> {
  let deleted = 0;
  for (const k of keys) {
    const full = safeUploadPath(k);
    if (!full) continue;
    const dir = path.dirname(full);
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    deleted++;
  }
  return deleted;
}

export async function listUploadKeys(): Promise<string[]> {
  try {
    const out: string[] = [];
    const walk = async (dir: string, rel: string) => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) await walk(path.join(dir, entry.name), rel ? `${rel}/${entry.name}` : entry.name);
        else out.push(rel ? `${rel}/${entry.name}` : entry.name);
      }
    };
    await walk(UPLOAD_DIR, '');
    return out;
  } catch {
    return [];
  }
}
