'use client';

import { api } from './api';
import type { MediaView } from './types';

interface Ticket { asset_id: string; upload_url: string; headers: Record<string, string>; mode: 'local' | 'r2' | 'stream' }
interface MediaStatus { id: string; kind: 'image' | 'video'; status: string; urls: { url: string | null; thumb: string | null; orig: string | null; feed: string | null }; width: number | null; height: number | null; blur_hash: string | null; failure_reason?: string | null }

async function finalizeMultipart(assetId: string, file: File): Promise<void> {
  const fd = new FormData();
  fd.append('file', file);
  const res = await fetch(`/api/media/${assetId}/finalize`, { method: 'POST', body: fd, credentials: 'same-origin' });
  if (!res.ok) {
    const payload = await res.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new Error(payload?.error?.message ?? 'Gagal memproses media.');
  }
}

export async function uploadImage(file: File): Promise<MediaView> {
  const t = await api<Ticket>('/api/media/images/presign', { body: { mime_type: file.type, size_bytes: file.size } });
  if (t.mode === 'local') {
    await finalizeMultipart(t.asset_id, file);
  } else {
    const put = await fetch(t.upload_url, { method: 'PUT', headers: t.headers, body: file });
    if (!put.ok) throw new Error('Gagal mengunggah gambar ke storage.');
    await api(`/api/media/${t.asset_id}/finalize`, { method: 'POST', body: {} });
  }
  const m = await api<MediaStatus>(`/api/media/${t.asset_id}`);
  const url = m.urls.feed ?? m.urls.url ?? m.urls.orig;
  return { id: m.id, kind: 'image', url, thumb_url: m.urls.thumb, orig_url: m.urls.orig, width: m.width, height: m.height, duration_ms: null, blur_hash: m.blur_hash, alt_text: null, mime_type: file.type };
}

export async function uploadVideo(file: File): Promise<MediaView> {
  const t = await api<Ticket>('/api/media/videos/presign', { body: { mime_type: file.type, size_bytes: file.size } });
  if (t.mode === 'local') {
    await finalizeMultipart(t.asset_id, file);
    const m = await api<MediaStatus>(`/api/media/${t.asset_id}`);
    return { id: m.id, kind: 'video', url: m.urls.orig ?? m.urls.url, thumb_url: m.urls.thumb, orig_url: m.urls.orig, width: m.width, height: m.height, duration_ms: null, blur_hash: m.blur_hash, alt_text: null, mime_type: file.type };
  }
  const put = await fetch(t.upload_url, { method: 'PATCH', headers: { ...t.headers, 'Upload-Offset': '0', 'Content-Type': 'application/offset+octet-stream' }, body: file });
  if (!put.ok) throw new Error('Gagal mengunggah video.');
  await api(`/api/media/${t.asset_id}/finalize`, { method: 'POST', body: {} });
  return { id: t.asset_id, kind: 'video', url: null, thumb_url: null, orig_url: null, width: null, height: null, duration_ms: null, blur_hash: null, alt_text: null, mime_type: file.type };
}
