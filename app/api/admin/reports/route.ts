import { json, pageLimit, route } from '@/lib/http';
import { requireAdmin } from '@/lib/session';
import { adminListReports } from '@/lib/services/misc';

export const GET = route(async (req) => {
  await requireAdmin();
  return json(await adminListReports(req.nextUrl.searchParams.get('status'), req.nextUrl.searchParams.get('cursor'), pageLimit(req.nextUrl.searchParams.get('limit'))));
});
