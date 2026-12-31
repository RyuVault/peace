import { q, one } from './db';
import { env } from './env';

export interface MailInput { to: string; subject: string; text: string; meta?: Record<string, unknown> }

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function mailLayout(title: string, lines: string[], cta?: { label: string; url: string }): string {
  const body = lines.map((l) => `<p style="margin:0 0 12px;font-size:15px;line-height:1.55;color:#1b1c1a">${escapeHtml(l)}</p>`).join('');
  const button = cta ? `<p style="margin:20px 0 8px"><a href="${escapeHtml(cta.url)}" style="display:inline-block;background:#056b5c;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:999px;font-weight:600;font-size:14px">${escapeHtml(cta.label)}</a></p><p style="margin:0 0 12px;font-size:12px;color:#5c5f5c;word-break:break-all">${escapeHtml(cta.url)}</p>` : '';
  return `<!doctype html><html><body style="margin:0;background:#f6f8f5;padding:28px 12px;font-family:Roboto,Arial,sans-serif"><div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:24px;padding:28px"><div style="font-size:13px;font-weight:700;letter-spacing:.08em;color:#3C6E63;margin-bottom:14px">PEACE</div><h1 style="margin:0 0 16px;font-size:22px;color:#1b1c1a">${escapeHtml(title)}</h1>${body}${button}<p style="margin:20px 0 0;font-size:12px;color:#8a8d8a">Kalau kamu tidak merasa meminta email ini, abaikan saja.</p></div></div></body></html>`;
}

// Selalu catat ke email_outbox (dev log). Kalau RESEND_API_KEY ada, kirim sungguhan.
export async function sendMail(input: MailInput): Promise<{ id: string; delivered: boolean }> {
  const html = mailLayout(input.subject, input.text.split('\n').filter(Boolean));
  const row = await one<{ id: string }>(
    `insert into public.email_outbox (to_email, subject, body, meta, provider) values ($1, $2, $3, $4::jsonb, $5) returning id`,
    [input.to, input.subject, input.text, JSON.stringify(input.meta ?? {}), env.resend.key ? 'resend' : 'console'],
  );
  const id = row!.id;
  if (!env.resend.key) {
    if (!env.isProd) console.log(`[mail:dev] to=${input.to} subject="${input.subject}"\n${input.text}`);
    await q('update public.email_outbox set sent_at = now() where id = $1', [id]);
    return { id, delivered: true };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.resend.key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.resend.from, to: [input.to], subject: input.subject, text: input.text, html }),
    });
    if (!res.ok) throw new Error(`Resend HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    await q('update public.email_outbox set sent_at = now() where id = $1', [id]);
    return { id, delivered: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[mail] kirim gagal:', msg);
    await q('update public.email_outbox set error = $1 where id = $2', [msg.slice(0, 500), id]);
    return { id, delivered: false };
  }
}

export async function recentDevMail(to: string): Promise<{ subject: string; body: string; created_at: string } | null> {
  if (env.isProd) return null;
  return one('select subject, body, created_at from public.email_outbox where lower(to_email::text) = lower($1) order by created_at desc limit 1', [to]);
}
