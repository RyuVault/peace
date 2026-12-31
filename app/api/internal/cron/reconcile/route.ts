import { json, requireCron, route } from '@/lib/http';
import { cronReconcile } from '@/lib/services/misc';

export const POST = route(async (req) => {
  requireCron(req);
  return json(await cronReconcile());
}, { csrf: false });
