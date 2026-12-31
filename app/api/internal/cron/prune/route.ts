import { json, requireCron, route } from '@/lib/http';
import { cronPrune } from '@/lib/services/misc';

export const POST = route(async (req) => {
  requireCron(req);
  return json(await cronPrune());
}, { csrf: false });
