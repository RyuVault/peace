import { NextResponse, type NextRequest } from 'next/server';
import { readUpload } from '@/lib/services/media';

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4',
};

// Penyaji file lokal (.data/uploads) dengan dukungan Range untuk video.
export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await ctx.params;
  const key = parts.map((p) => decodeURIComponent(p)).join('/');
  const file = await readUpload(key);
  if (!file) return new NextResponse('Not found', { status: 404 });
  const ext = key.split('.').pop()?.toLowerCase() || '';
  const type = MIME[ext] || 'application/octet-stream';
  const etag = `"${file.size.toString(16)}-${key.length.toString(16)}"`;
  const headers: Record<string, string> = {
    'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=31536000, immutable', ETag: etag,
    'X-Content-Type-Options': 'nosniff',
  };
  const range = req.headers.get('range');
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, file.size - Number(m[2] || 0));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), file.size - 1) : file.size - 1;
      if (start > end || start >= file.size) return new NextResponse(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } });
      const chunk = file.data.subarray(start, end + 1);
      return new NextResponse(new Uint8Array(chunk), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${file.size}`, 'Content-Length': String(chunk.length) } });
    }
  }
  return new NextResponse(new Uint8Array(file.data), { status: 200, headers: { ...headers, 'Content-Length': String(file.size) } });
}
