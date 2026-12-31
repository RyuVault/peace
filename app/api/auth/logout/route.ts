import { noContent, route } from '@/lib/http';
import { endSession, optionalAuth } from '@/lib/session';

export const POST = route(async () => {
  await optionalAuth();
  await endSession();
  return noContent();
});
