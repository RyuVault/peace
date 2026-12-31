// Konfigurasi server. Semua opsional untuk mode lokal; tidak ada rahasia yang di-hardcode.
export const env = {
  get isProd() { return process.env.NODE_ENV === 'production'; },
  get appUrl() { return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, ''); },
  get sessionSecret() { return process.env.SESSION_SECRET || 'peace-dev-session-secret-set-SESSION_SECRET-please-1234567890'; },
  get cursorSecret() { return process.env.CURSOR_SECRET || process.env.SESSION_SECRET || 'peace-dev-cursor-secret-set-CURSOR_SECRET-please-1234567890'; },
  get cronSecret() { return process.env.CRON_SECRET || ''; },
  get resend() { return { key: process.env.RESEND_API_KEY || '', from: process.env.MAIL_FROM || 'Peace <no-reply@peace.local>' }; },
  get r2() {
    return {
      accountId: process.env.R2_ACCOUNT_ID || '', accessKeyId: process.env.R2_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.R2_SECRET_ACCESS_KEY || '', bucket: process.env.R2_BUCKET || '',
      publicUrl: (process.env.R2_PUBLIC_URL || '').replace(/\/+$/, ''),
    };
  },
  get stream() {
    return { accountId: process.env.STREAM_ACCOUNT_ID || '', token: process.env.STREAM_API_TOKEN || '', webhookSecret: process.env.STREAM_WEBHOOK_SECRET || '' };
  },
  get vapid() {
    return { publicKey: process.env.VAPID_PUBLIC_KEY || '', privateKey: process.env.VAPID_PRIVATE_KEY || '', subject: process.env.VAPID_SUBJECT || 'mailto:admin@peace.local' };
  },
  get devExposeOtp(): boolean {
    if (process.env.DEV_EXPOSE_OTP === '0') return false;
    if (process.env.DEV_EXPOSE_OTP === '1') return true;
    return process.env.NODE_ENV !== 'production';
  },
  get localPgUrl() { return `postgres://peace:peace@127.0.0.1:${process.env.LOCAL_PG_PORT || 54329}/peace`; },
  get databaseUrl() { return process.env.DATABASE_URL || this.localPgUrl; },
  get r2Enabled() { const r = this.r2; return Boolean(r.accountId && r.accessKeyId && r.secretAccessKey && r.bucket); },
  get streamEnabled() { const s = this.stream; return Boolean(s.accountId && s.token); },
  get inngestEnabled() { return Boolean(process.env.INNGEST_EVENT_KEY); },
};
