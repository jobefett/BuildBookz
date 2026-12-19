/**
 * lookup-book: finds books in Open Library / Google Books and stores the chosen one in the
 * shared catalogue. Only signed-in readers may call it; it writes with the service role,
 * which is the only role allowed to write `books`. The Google Books key never leaves here.
 *
 * POST { action: 'search', query, lang, page? } → { results: SearchHit[], hasMore }
 * POST { action: 'import', source, id }   → { book: { id, slug } }
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import jpeg from 'npm:jpeg-js@0.4.4';

import {
  type BookStore,
  type LookupDeps,
  type SearchPage,
  type StoredBook,
  LookupError,
  importBook,
  markStored,
  requestSchema,
  search,
} from './lookup.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SECRET_KEY = secretKey();
const GOOGLE_BOOKS_API_KEY = Deno.env.get('GOOGLE_BOOKS_API_KEY') || null;

/** The browser calls this function from the app's own origin (local dev, Vercel). */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const STORED_COLUMNS = 'id, slug, isbn13, external_source, external_id, work_id, match_key';

const store: BookStore = {
  async findByExternal(source, ids) {
    if (!ids.length) return [];
    const { data, error } = await admin
      .from('books')
      .select(STORED_COLUMNS)
      .eq('external_source', source)
      .in('external_id', ids);
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async findByIsbn(isbns) {
    if (!isbns.length) return [];
    const { data, error } = await admin.from('books').select(STORED_COLUMNS).in('isbn13', isbns);
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async findByWork(works) {
    if (!works.length) return [];
    const { data, error } = await admin.from('books').select(STORED_COLUMNS).in('work_id', works);
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async matchBooks(items) {
    if (!items.length) return [];
    const { data, error } = await admin.rpc('match_books', { items });
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async takenSlugs(slugs) {
    const { data, error } = await admin.from('books').select('slug').in('slug', slugs);
    if (error) throw error;
    return new Set((data ?? []).map((row: { slug: string }) => row.slug));
  },
  async insert(book) {
    const { data, error } = await admin.from('books').insert(book).select(STORED_COLUMNS).single();
    if (error?.code === '23505') return null;
    if (error) throw error;
    return data as StoredBook;
  },
};

/** Covers are small; the limits only stop a file that claims to be huge. */
const decodeJpeg: LookupDeps['decodeJpeg'] = (bytes) =>
  jpeg.decode(bytes, {
    useTArray: true,
    formatAsRGBA: true,
    maxResolutionInMP: 4,
    maxMemoryUsageInMB: 64,
  });

/** Search results per query, kept for a while in this worker (Open Library is slow). */
const searchCache = new Map<string, { at: number; found: SearchPage }>();
const SEARCH_TTL_MS = 10 * 60 * 1000;
const SEARCH_CACHE_SIZE = 200;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  if (!(await signedIn(request))) return json({ error: 'unauthorized' }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'invalid_request' }, 400);

  const deps: LookupDeps = { fetch, store, googleKey: GOOGLE_BOOKS_API_KEY, decodeJpeg };
  try {
    if (parsed.data.action === 'search') {
      const { query, lang, page } = parsed.data;
      const key = `${lang}:${page}:${query.toLowerCase()}`;
      const cached = searchCache.get(key);
      // stored books may have appeared since, so only external results come from the cache
      const found =
        cached && Date.now() - cached.at < SEARCH_TTL_MS
          ? { ...cached.found, results: await refreshSlugs(cached.found.results) }
          : await search(deps, query, lang, page);
      remember(key, found);
      return json(found);
    }
    const book = await importBook(deps, parsed.data.source, parsed.data.id);
    return json({ book });
  } catch (error) {
    if (error instanceof LookupError) {
      const status = error.code === 'not_found' ? 404 : error.code === 'conflict' ? 409 : 502;
      return json({ error: error.code }, status);
    }
    console.error('lookup-book failed', error);
    return json({ error: 'internal' }, 500);
  }
});

/** Verifies the caller's access token (signature and expiry) with Supabase Auth. */
async function signedIn(request: Request): Promise<boolean> {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return false;
  const { data, error } = await admin.auth.getClaims(token);
  return !error && !!data?.claims?.sub && data.claims.role === 'authenticated';
}

/** Cached results: books stored since then (by anyone) get their slug. */
async function refreshSlugs(results: SearchPage['results']): Promise<SearchPage['results']> {
  if (results.every((r) => r.slug)) return results;
  const marked = await markStored(
    store,
    results.filter((r) => !r.slug),
  );
  return results.map((r) =>
    r.slug ? r : (marked.find((m) => m.source === r.source && m.id === r.id) ?? r),
  );
}

function remember(key: string, found: SearchPage): void {
  searchCache.delete(key);
  searchCache.set(key, { at: Date.now(), found });
  while (searchCache.size > SEARCH_CACHE_SIZE) {
    searchCache.delete(searchCache.keys().next().value as string);
  }
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

/** New projects expose `SUPABASE_SECRET_KEYS` (JSON); older ones the service role JWT. */
function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const first = parsed['default'] ?? Object.values(parsed)[0];
      if (first) return first;
    } catch {
      // fall through to the legacy key
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
