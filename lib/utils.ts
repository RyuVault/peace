export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function timeAgo(iso: string | Date | null | undefined, locale: 'en' | 'id' = 'id'): string {
  if (!iso) return '';
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const sec = Math.max(1, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return locale === 'id' ? `${sec} dtk` : `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return locale === 'id' ? `${min} mnt` : `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return locale === 'id' ? `${hr} j` : `${hr}h`;
  const day = Math.floor(hr / 24);
  if (day < 7) return locale === 'id' ? `${day} hr` : `${day}d`;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

export function fullDate(iso: string | Date, locale: 'en' | 'id' = 'id'): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const date = d.toLocaleDateString(locale === 'id' ? 'id-ID' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  const time = d.toLocaleTimeString(locale === 'id' ? 'id-ID' : 'en-US', { hour: '2-digit', minute: '2-digit' });
  return `${time} · ${date}`;
}

export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')} rb`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')} jt`;
}

export function formatCountEn(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_PALETTE = [
  ['#3C6E63', '#A0F2DF'], ['#7A4E86', '#EAD6F0'], ['#9C5B42', '#FFD8C7'], ['#4B6178', '#D3E4FA'],
  ['#A8730A', '#FFE08A'], ['#8B4A5C', '#FFD3DD'], ['#2F6B8A', '#C4E7FF'], ['#5C6B2F', '#E1F0B8'],
];

export function avatarGradient(seed: string): [string, string] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length] as [string, string];
}

export function extractMentions(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(^|[^A-Za-z0-9_])@([A-Za-z0-9_]{3,15})\b/g)) out.add(m[2].toLowerCase());
  return [...out];
}

export function extractHashtags(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(/(^|[^A-Za-z0-9_#&])#([A-Za-z0-9_]{1,50})\b/g)) out.add(m[2]);
  return [...out];
}

export function normalizeWebsite(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.') || u.hostname.length > 100) return null;
    return u.toString().slice(0, 100);
  } catch {
    return null;
  }
}

export function parseCursorLimit(searchParams: URLSearchParams, fallback = 20, max = 50): { limit: number } {
  const raw = Number(searchParams.get('limit') ?? fallback);
  if (!Number.isFinite(raw)) return { limit: fallback };
  return { limit: Math.min(Math.max(Math.trunc(raw), 1), max) };
}

export function slugifyUsername(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 15);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
