import { json, route } from '@/lib/http';
import { health } from '@/lib/services/misc';

export const GET = route(async () => json(await health()));
