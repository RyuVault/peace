import { z } from 'zod';
import { json, readJson, route } from '@/lib/http';
import { requireAuth } from '@/lib/session';
import { addSavedSearch, listSavedSearches } from '@/lib/services/search';

const body = z.object({ query: z.string().min(1).max(200) });

export const GET = route(async () => {
  const auth = await requireAuth();
  return json({ items: await listSavedSearches(auth.profile.id) });
});

export const POST = route(async (req) => {
  const auth = await requireAuth();
  const input = await readJson(req, body);
  return json({ item: await addSavedSearch(auth.profile.id, input.query) }, { status: 201 });
});
