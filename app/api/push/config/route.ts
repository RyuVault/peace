import { json, route } from '@/lib/http';
import { pushConfig } from '@/lib/services/misc';

export const GET = route(async () => json(await pushConfig()));
