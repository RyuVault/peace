import { json, route } from '@/lib/http';
import { LIMITS, TOPICS, SEED_COLORS } from '@/lib/constants';
import { env } from '@/lib/env';

export const GET = route(async () => json({
  limits: LIMITS,
  topics: TOPICS,
  seeds: SEED_COLORS,
  flags: { r2: env.r2Enabled, stream: env.streamEnabled, inngest: env.inngestEnabled, resend: Boolean(env.resend.key), push: Boolean(env.vapid.publicKey) },
}));
