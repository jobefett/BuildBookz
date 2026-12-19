/**
 * The lookup-book flow without Deno or database specifics (tested with Vitest):
 *  - search: catalogue first for an ISBN, then Open Library, then Google Books (only with a key);
 *    candidates that are already in the catalogue carry their slug.
 *  - import: an already stored book is returned as it is (the catalogue is the cache): the
 *    same record, the same Open Library work, the same ISBN, or the same title and first
 *    author (another edition); otherwise the full record gets a free slug and the two colours
 *    of its cover, and is inserted.
 */
import { z } from 'npm:zod@4';

import { type Pixels, readCoverColors } from './colors.ts';
import { matchKey, slugCandidates, toIsbn13 } from './normalize.ts';
import {
  type BookRecord,
  type Candidate,
  type Fetch,
  type Source,
  ID_PATTERNS,
  dedupeCandidates,
  mediumCover,
  googleBooksByIsbn,
  googleBooksDetails,
  openLibraryByIsbn,
  openLibraryDetails,
  searchGoogleBooks,
  searchOpenLibrary,
} from './sources.ts';

/** Open Library pages are slow and get less relevant; ten pages are a hundred works. */
export const MAX_PAGE = 10;

export const requestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('search'),
    query: z.string().trim().min(2).max(200),
    lang: z.enum(['sr', 'en']).default('sr'),
    page: z.number().int().min(1).max(MAX_PAGE).default(1),
  }),
  z
    .object({
      action: z.literal('import'),
      source: z.enum(['openlibrary', 'googlebooks']),
      id: z.string().max(40),
    })
    .refine((value) => ID_PATTERNS[value.source].test(value.id), { path: ['id'] }),
]);

export type LookupRequest = z.infer<typeof requestSchema>;

export interface StoredBook {
  id: string;
  slug: string;
  isbn13: string | null;
  external_source: string;
  external_id: string | null;
  work_id: string | null;
  /** public.book_match_key(title, first author) */
  match_key: string;
}

/** A title and first author to look up by public.book_match_key(). */
export interface TitleAuthor {
  title: string;
  author: string | null;
}

/** A row for the books table. */
export interface NewBook extends BookRecord {
  slug: string;
  /** The cover's main and accent colour; both null when the image could not be read. */
  cover_c1: string | null;
  cover_c2: string | null;
}

/** What the function needs from the database (service role). */
export interface BookStore {
  findByExternal(source: Source, ids: string[]): Promise<StoredBook[]>;
  findByIsbn(isbns: string[]): Promise<StoredBook[]>;
  findByWork(works: string[]): Promise<StoredBook[]>;
  /** Stored books with the same title and first author, oldest first. */
  matchBooks(items: TitleAuthor[]): Promise<StoredBook[]>;
  takenSlugs(slugs: string[]): Promise<Set<string>>;
  /** Null when a unique constraint was hit (another request stored it first). */
  insert(book: NewBook): Promise<StoredBook | null>;
}

export interface LookupDeps {
  fetch: Fetch;
  store: BookStore;
  googleKey: string | null;
  /** Turns a JPEG into pixels (a library the pure modules do not import). */
  decodeJpeg: (jpeg: Uint8Array) => Pixels;
}

/** A candidate with the catalogue book it already is (slug and id), if any. */
export type SearchHit = Candidate & { slug: string | null; book_id: string | null };

/** One page of search results; `hasMore` when the next page has more. */
export interface SearchPage {
  results: SearchHit[];
  hasMore: boolean;
}

/** Results per page; Google Books fills up the first page when Open Library finds fewer than ENOUGH. */
export const PAGE_SIZE = 10;
const ENOUGH = 5;

export async function search(
  deps: LookupDeps,
  query: string,
  lang: string,
  page = 1,
): Promise<SearchPage> {
  const isbn = toIsbn13(query);
  const found = isbn
    ? { candidates: page === 1 ? await searchIsbn(deps, isbn) : [], hasMore: false }
    : await searchText(deps, query, lang, page);
  return {
    results: await markStored(deps.store, dedupeCandidates(found.candidates)),
    hasMore: found.hasMore,
  };
}

async function searchIsbn(deps: LookupDeps, isbn: string): Promise<Candidate[]> {
  const local = await deps.store.findByIsbn([isbn]);
  if (local.length) return [];
  const fromOl = await openLibraryByIsbn(deps.fetch, isbn).catch(() => null);
  if (fromOl) return [fromOl];
  if (!deps.googleKey) return [];
  const fromGoogle = await googleBooksByIsbn(deps.fetch, isbn, deps.googleKey).catch(() => null);
  return fromGoogle ? [fromGoogle] : [];
}

/**
 * Open Library pages through all its matches; Google Books (with a key) only fills up a
 * first page that Open Library left nearly empty, so it has no further pages of its own.
 */
async function searchText(
  deps: LookupDeps,
  query: string,
  lang: string,
  page: number,
): Promise<{ candidates: Candidate[]; hasMore: boolean }> {
  let results: Candidate[] = [];
  let total = 0;
  let olFailed = false;
  try {
    const found = await searchOpenLibrary(deps.fetch, query, lang, page, PAGE_SIZE);
    results = found.candidates;
    total = found.total;
  } catch {
    olFailed = true;
  }
  if (page === 1 && deps.googleKey && results.length < ENOUGH) {
    const google = await searchGoogleBooks(deps.fetch, query, lang, deps.googleKey).catch(() => []);
    results = [...results, ...google];
  }
  if (olFailed && !results.length) throw new LookupError('upstream');
  return { candidates: results, hasMore: page < MAX_PAGE && page * PAGE_SIZE < total };
}

/**
 * Adds the catalogue slug to candidates that are already stored: the same record, the same
 * Open Library work, the same ISBN, or the same title and first author.
 */
export async function markStored(store: BookStore, candidates: Candidate[]): Promise<SearchHit[]> {
  if (!candidates.length) return [];
  const bySource = (source: Source) =>
    candidates.filter((c) => c.source === source).map((c) => c.id);
  const isbns = candidates.map((c) => c.isbn13).filter((i): i is string => !!i);
  const works = candidates.map((c) => c.work).filter((w): w is string => !!w);
  const [ol, google, byIsbn, byWork, byTitle] = await Promise.all([
    store.findByExternal('openlibrary', bySource('openlibrary')),
    store.findByExternal('googlebooks', bySource('googlebooks')),
    store.findByIsbn(isbns),
    store.findByWork(works),
    store.matchBooks(candidates.map(titleAuthor)),
  ]);
  return candidates.map((c) => {
    const key = matchKey(c.title, c.authors[0]);
    const stored =
      [...ol, ...google].find((b) => b.external_source === c.source && b.external_id === c.id) ??
      (c.work ? byWork.find((b) => b.work_id === c.work) : undefined) ??
      (c.isbn13 ? byIsbn.find((b) => b.isbn13 === c.isbn13) : undefined) ??
      byTitle.find((b) => b.match_key === key);
    return { ...c, slug: stored?.slug ?? null, book_id: stored?.id ?? null };
  });
}

const titleAuthor = (book: { title: string; authors: string[] }): TitleAuthor => ({
  title: book.title,
  author: book.authors[0] ?? null,
});

/** The book already in the catalogue for this record, if any (another edition counts). */
async function storedCopy(store: BookStore, record: BookRecord): Promise<StoredBook | undefined> {
  if (record.work_id) {
    const sameWork = (await store.findByWork([record.work_id]))[0];
    if (sameWork) return sameWork;
  }
  if (record.isbn13) {
    const sameIsbn = (await store.findByIsbn([record.isbn13]))[0];
    if (sameIsbn) return sameIsbn;
  }
  return (await store.matchBooks([titleAuthor(record)]))[0];
}

export async function importBook(
  deps: LookupDeps,
  source: Source,
  id: string,
): Promise<{ id: string; slug: string }> {
  const existing = (await deps.store.findByExternal(source, [id]))[0];
  if (existing) return pick(existing);

  let record: BookRecord | null;
  try {
    record =
      source === 'openlibrary'
        ? await openLibraryDetails(deps.fetch, id)
        : deps.googleKey
          ? await googleBooksDetails(deps.fetch, id, deps.googleKey)
          : null;
  } catch {
    throw new LookupError('upstream');
  }
  if (!record) throw new LookupError('not_found');

  const copy = await storedCopy(deps.store, record);
  if (copy) return pick(copy);

  const cover = record.cover_url ? mediumCover(record.cover_url) : null;
  const colors = await readCoverColors(deps.fetch, deps.decodeJpeg, cover);

  // two tries: a parallel import of the same book or a slug taken in between
  for (let attempt = 0; attempt < 2; attempt++) {
    const candidates = slugCandidates(record.title, record.authors);
    const taken = await deps.store.takenSlugs(candidates);
    const slug = candidates.find((s) => !taken.has(s));
    if (!slug) throw new LookupError('conflict');
    const inserted = await deps.store.insert({
      ...record,
      slug,
      cover_c1: colors?.c1 ?? null,
      cover_c2: colors?.c2 ?? null,
    });
    if (inserted) return pick(inserted);
    const raced =
      (await deps.store.findByExternal(source, [id]))[0] ?? (await storedCopy(deps.store, record));
    if (raced) return pick(raced);
  }
  throw new LookupError('conflict');
}

const pick = (book: StoredBook) => ({ id: book.id, slug: book.slug });

export type LookupErrorCode = 'upstream' | 'not_found' | 'conflict';

export class LookupError extends Error {
  constructor(readonly code: LookupErrorCode) {
    super(code);
  }
}
