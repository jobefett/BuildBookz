/**
 * lookup-book: finds books in Open Library, lists their editions and stores the chosen one in the
 * shared catalogue. Only signed-in readers may call it; it writes with the service role, which is
 * the only role allowed to write `books`.
 *
 * POST { action: 'search', query, lang, page? }    → { results, maybe: SearchHit[], hasMore }
 * POST { action: 'editions', work }                → { editions: Edition[] }
 * POST { action: 'preview', id }                   → { book: BookPreview }  (stores nothing)
 * POST { action: 'import', id }                    → { book: { id, slug } }
 * POST { action: 'isbn', isbn, book?, work? }      → { match, edition }
 * POST { action: 'add_edition', base, title, … }   → { book: { id, slug } }
 * POST { action: 'edit_edition', book, title, … }  → { book: { id, slug } }
 * An error answers { error: code, edition?, wait? }; `too_many` says how many seconds to wait.
 */
import { createClient } from 'npm:@supabase/supabase-js@2';
import jpeg from 'npm:jpeg-js@0.4.4';

import { secondsToWait } from './limits.ts';
import {
  type BookStore,
  type LookupDeps,
  type LookupErrorCode,
  type SearchPage,
  type StoredBook,
  type StoredEdition,
  LookupError,
  addEdition,
  editEdition,
  editions,
  importBook,
  markStored,
  preview,
  requestSchema,
  search,
  whoseIsbn,
} from './lookup.ts';
import type { Edition } from './sources.ts';
import { wikimedia } from './titles.ts';

/**
 * The site's address, told to Wikidata and Wikipedia as their rules ask. After a move to another
 * domain: change it here and deploy, or set the function's secret SITE_URL.
 */
const SITE_URL = Deno.env.get('SITE_URL') || 'https://buildbookz.vercel.app';
/** One for the worker, so that a "wait" holds for every request. */
const askWikimedia = wikimedia(fetch, SITE_URL);

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SECRET_KEY = secretKey();

/** The browser calls this function from the app's own origin (local dev, Vercel). */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const admin = createClient(SUPABASE_URL, SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const STORED_COLUMNS =
  'id, slug, isbn13, external_source, external_id, work_id, match_key, story_id';
const EDITION_COLUMNS = `${STORED_COLUMNS}, title, work_title, authors, genres, first_year, publisher, published_year, language, cover_url`;
/** A title neither Wikidata nor Wikipedia knew is asked again after a month. */
const ASK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * What was not found before this moment is asked again, because the search has learned something
 * since (titles typed without accents). Move it when it learns more; a time soon after the
 * deployment is fine, until then such titles are only asked again and again.
 */
const SEARCH_CHANGED = Date.parse('2026-12-24T00:00:00Z');

const store: BookStore = {
  async findByExternal(ids) {
    if (!ids.length) return [];
    const { data, error } = await admin
      .from('books')
      .select(STORED_COLUMNS)
      .eq('external_source', 'openlibrary')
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
    const { data, error } = await admin
      .from('books')
      .select(STORED_COLUMNS)
      .in('work_id', works)
      .order('created_at')
      .order('id');
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async matchBooks(items) {
    if (!items.length) return [];
    const { data, error } = await admin.rpc('match_books', { items });
    if (error) throw error;
    return (data ?? []) as StoredBook[];
  },
  async byId(id) {
    const { data, error } = await admin
      .from('books')
      .select(EDITION_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw error;
    return data as unknown as StoredEdition | null;
  },
  async editionsOf(story) {
    const { data, error } = await admin.from('books').select(EDITION_COLUMNS).eq('story_id', story);
    if (error) throw error;
    return (data ?? []) as unknown as StoredEdition[];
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
  async update(id, change) {
    const { error } = await admin.from('books').update(change).eq('id', id);
    if (error?.code === '23505') return false;
    if (error) throw error;
    return true;
  },
  async mayCorrect(book, reader) {
    const { data, error } = await admin.rpc('may_correct_edition', { book, reader });
    if (error) throw error;
    return data === true;
  },
  async knownTitle(key) {
    const { data, error } = await admin
      .from('title_lookups')
      .select('original_title, author, work_id, checked_at')
      .eq('title', key)
      .maybeSingle();
    if (error) throw error;
    if (!data) return undefined;
    const { original_title, author, work_id: work } = data;
    if (!original_title) {
      const checked = Date.parse(data.checked_at);
      if (checked < SEARCH_CHANGED || Date.now() - checked > ASK_AGAIN_MS) return undefined;
    }
    return author ? { original_title, author, work } : null;
  },
  async rememberTitle(key, known) {
    const { error } = await admin.from('title_lookups').upsert({
      title: key,
      original_title: known?.original_title ?? null,
      author: known?.author ?? null,
      work_id: known?.work ?? null,
      checked_at: new Date().toISOString(),
    });
    if (error) throw error;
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
/** Lists of editions, the same way: a classic's list is large and slow to get. */
const editionsCache = new Map<string, { at: number; found: Edition[] }>();
const EDITIONS_TTL_MS = 60 * 60 * 1000;
const EDITIONS_CACHE_SIZE = 30;

const STATUS: Record<LookupErrorCode, number> = {
  upstream: 502,
  not_found: 404,
  not_yours: 403,
  conflict: 409,
  exists: 409,
  other_book: 409,
  too_many: 429,
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const reader = await readerOf(request);
  if (!reader) return json({ error: 'unauthorized' }, 401);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'invalid_request' }, 400);

  const deps: LookupDeps = {
    fetch,
    wikimedia: askWikimedia,
    store,
    decodeJpeg,
    count: (use) =>
      secondsToWait(async (kind, rules) => {
        const { data, error } = await admin.rpc('take_lookup', { reader, kind, rules });
        if (error) throw error;
        return data as number;
      }, use),
  };
  const asked = parsed.data;
  try {
    switch (asked.action) {
      case 'search': {
        const { query, lang, page } = asked;
        const key = `${lang}:${page}:${query.toLowerCase()}`;
        const cached = fresh(searchCache, key, SEARCH_TTL_MS);
        // stored books may have appeared since, so only external results come from the cache
        const found = cached
          ? { ...cached, results: await refreshStored(cached.results) }
          : await search(deps, query, lang, page);
        remember(searchCache, key, found, SEARCH_CACHE_SIZE);
        return json(found);
      }
      case 'editions': {
        const found =
          fresh(editionsCache, asked.work, EDITIONS_TTL_MS) ?? (await editions(deps, asked.work));
        remember(editionsCache, asked.work, found, EDITIONS_CACHE_SIZE);
        return json({ editions: found });
      }
      case 'preview':
        return json({ book: await preview(deps, asked.id) });
      case 'import':
        return json({ book: await importBook(deps, asked.id) });
      case 'isbn':
        return json(await whoseIsbn(deps, asked.isbn, asked.book, asked.work));
      case 'add_edition':
        return json({ book: await addEdition(deps, reader, asked) });
      case 'edit_edition':
        return json({ book: await editEdition(deps, reader, asked) });
    }
  } catch (error) {
    if (error instanceof LookupError) {
      const { code, edition, wait } = error;
      return json({ error: code, edition, wait }, STATUS[code]);
    }
    console.error('lookup-book failed', error);
    return json({ error: 'internal' }, 500);
  }
});

/** The caller's id, when their access token is valid (signature and expiry, Supabase Auth). */
async function readerOf(request: Request): Promise<string | null> {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getClaims(token);
  return !error && data?.claims?.role === 'authenticated' ? (data.claims.sub ?? null) : null;
}

/** Cached results: books stored since then (by anyone) get their slug. */
async function refreshStored(results: SearchPage['results']): Promise<SearchPage['results']> {
  const open = results.filter((hit) => !hit.slug);
  if (!open.length) return results;
  const marked = new Map((await markStored(store, open)).map((hit) => [hit.id, hit]));
  return results.map((hit) => {
    const now = marked.get(hit.id);
    return now ? { ...now, known_as: hit.known_as } : hit;
  });
}

function fresh<T>(
  cache: Map<string, { at: number; found: T }>,
  key: string,
  ttl: number,
): T | null {
  const entry = cache.get(key);
  if (entry && Date.now() - entry.at < ttl) return entry.found;
  cache.delete(key);
  return null;
}

/** Keeps the newest answers; one read again keeps the time it was fetched. */
function remember<T>(
  cache: Map<string, { at: number; found: T }>,
  key: string,
  found: T,
  size: number,
): void {
  const at = cache.get(key)?.at ?? Date.now();
  cache.delete(key);
  cache.set(key, { at, found });
  while (cache.size > size) cache.delete(cache.keys().next().value as string);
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
