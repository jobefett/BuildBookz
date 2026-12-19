/**
 * Open Library (primary, no key) and Google Books (fallback, only with an API key).
 * Search returns light candidates; `details` fetches the full record for one candidate.
 * Every function takes `fetch` so tests can replace the network.
 */
import { mapGenres, type GenreId } from './genres.ts';
import {
  cleanAuthors,
  cleanText,
  firstIsbn13,
  httpsUrl,
  matchKey,
  parsePages,
  parseYear,
} from './normalize.ts';

export type Source = 'openlibrary' | 'googlebooks';
export type Fetch = typeof fetch;

/** One search hit, shown to the reader before anything is stored. */
export interface Candidate {
  source: Source;
  id: string;
  /** The Open Library work the hit belongs to (null for Google Books). */
  work: string | null;
  title: string;
  authors: string[];
  year: number | null;
  publisher: string | null;
  isbn13: string | null;
  cover_url: string | null;
}

/** Everything the books table needs, except the slug. */
export interface BookRecord {
  external_source: Source;
  external_id: string;
  /** The Open Library work (one catalogue row per work). */
  work_id: string | null;
  title: string;
  authors: string[];
  publisher: string | null;
  published_year: number | null;
  pages: number | null;
  isbn13: string | null;
  cover_url: string | null;
  genres: GenreId[];
}

export const OPEN_LIBRARY = 'https://openlibrary.org';
const OL_COVERS = 'https://covers.openlibrary.org/b/id';
const GOOGLE_BOOKS = 'https://www.googleapis.com/books/v1/volumes';
const TIMEOUT_MS = 6000;

/** Valid external ids, so nothing else ever reaches a URL we build. */
export const ID_PATTERNS: Record<Source, RegExp> = {
  openlibrary: /^OL\d{1,12}[MW]$/,
  googlebooks: /^[A-Za-z0-9_-]{8,20}$/,
};

/** The lookup-book function identifies itself, as Open Library asks API clients to do. */
const HEADERS = { 'User-Agent': 'BuildBookz/1.0 (lookup-book)', Accept: 'application/json' };

async function getJson<T>(fetchFn: Fetch, url: string): Promise<T | null> {
  const response = await fetchFn(url, {
    headers: HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${new URL(url).host} answered ${response.status}`);
  return (await response.json()) as T;
}

/** Large covers are stored with the book; search results show the medium size. */
const olCover = (id: number | undefined, size: 'M' | 'L' = 'L') =>
  id && id > 0 ? `${OL_COVERS}/${id}-${size}.jpg` : null;

/** The medium image of a stored cover: enough for its colours, and quick to read. */
export const mediumCover = (url: string) =>
  url.startsWith(`${OL_COVERS}/`) ? url.replace(/-L\.jpg$/, '-M.jpg') : url;

// ---------------------------------------------------------------------------
// Open Library
// ---------------------------------------------------------------------------

interface OlSearchDoc {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  isbn?: string[];
  publisher?: string[];
  editions?: {
    docs?: {
      key: string;
      title?: string;
      cover_i?: number;
      isbn?: string[];
      publisher?: string[];
      publish_year?: number[];
    }[];
  };
}

const OL_FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'cover_i',
  'editions',
  'editions.key',
  'editions.title',
  'editions.cover_i',
  'editions.isbn',
  'editions.publisher',
  'editions.publish_year',
].join(',');

/** One page of an Open Library search and how many works match in total. */
export interface OlSearchPage {
  candidates: Candidate[];
  total: number;
}

/**
 * Title/author search; each work is represented by its best edition for the language.
 * `page` starts at 1.
 */
export async function searchOpenLibrary(
  fetchFn: Fetch,
  query: string,
  lang: string,
  page = 1,
  limit = 10,
): Promise<OlSearchPage> {
  const url = new URL(`${OPEN_LIBRARY}/search.json`);
  url.searchParams.set('q', query);
  url.searchParams.set('lang', lang);
  url.searchParams.set('page', String(page));
  url.searchParams.set('limit', String(limit));
  url.searchParams.set('fields', OL_FIELDS);
  const data = await getJson<{ docs?: OlSearchDoc[]; numFound?: number }>(fetchFn, url.toString());
  const docs = data?.docs ?? [];
  const total = typeof data?.numFound === 'number' ? data.numFound : docs.length;
  return { candidates: docs.flatMap(olCandidate), total };
}

function olCandidate(doc: OlSearchDoc): Candidate[] {
  const edition = doc.editions?.docs?.[0];
  const key = (edition?.key ?? doc.key).split('/').pop() ?? '';
  const title = cleanText(edition?.title ?? doc.title, 300);
  if (!title || !ID_PATTERNS.openlibrary.test(key)) return [];
  return [
    {
      source: 'openlibrary',
      id: key,
      work: workId(doc.key),
      title,
      authors: cleanAuthors(doc.author_name),
      year: parseYear(edition?.publish_year?.[0] ?? doc.first_publish_year),
      publisher: cleanText(edition?.publisher?.[0], 200),
      isbn13: firstIsbn13(edition?.isbn),
      cover_url: olCover(edition?.cover_i ?? doc.cover_i, 'M'),
    },
  ];
}

interface OlEdition {
  key: string;
  title?: string;
  subtitle?: string;
  authors?: { key: string }[];
  works?: { key: string }[];
  publishers?: string[];
  publish_date?: string;
  number_of_pages?: number;
  isbn_13?: string[];
  isbn_10?: string[];
  covers?: number[];
  subjects?: string[];
}

interface OlWork {
  key: string;
  title?: string;
  authors?: { author?: { key: string } }[];
  subjects?: string[];
  covers?: number[];
  first_publish_date?: string;
}

/** The edition (M) or work (W) with author names and subjects resolved. */
export async function openLibraryDetails(fetchFn: Fetch, id: string): Promise<BookRecord | null> {
  if (!ID_PATTERNS.openlibrary.test(id)) return null;
  const isWork = id.endsWith('W');
  const edition = isWork
    ? null
    : await getJson<OlEdition>(fetchFn, `${OPEN_LIBRARY}/books/${id}.json`);
  if (!isWork && !edition) return null;

  const workKey = isWork ? `/works/${id}` : edition?.works?.[0]?.key;
  const work = workKey ? await getJson<OlWork>(fetchFn, `${OPEN_LIBRARY}${workKey}.json`) : null;
  if (isWork && !work) return null;

  // the edition's authors, or the work's when the edition names none (or only a placeholder
  // such as "[author not identified]", which cleanAuthors drops)
  const editionAuthors = await authorNames(
    fetchFn,
    edition?.authors?.map((a) => a.key),
  );
  const authors = editionAuthors.length
    ? editionAuthors
    : await authorNames(
        fetchFn,
        work?.authors?.map((a) => a.author?.key).filter((k): k is string => !!k),
      );

  const title = cleanText(edition?.title ?? work?.title, 300);
  if (!title) return null;
  return {
    external_source: 'openlibrary',
    external_id: id,
    work_id: workId(workKey),
    title,
    authors,
    publisher: cleanText(edition?.publishers?.[0], 200),
    published_year: parseYear(edition?.publish_date ?? work?.first_publish_date),
    pages: parsePages(edition?.number_of_pages),
    isbn13: firstIsbn13([...(edition?.isbn_13 ?? []), ...(edition?.isbn_10 ?? [])]),
    cover_url: olCover(edition?.covers?.[0] ?? work?.covers?.[0]),
    genres: mapGenres([...(work?.subjects ?? []), ...(edition?.subjects ?? [])]),
  };
}

/** Resolved, cleaned names of Open Library author keys (at most 5). */
async function authorNames(fetchFn: Fetch, keys: readonly string[] | undefined): Promise<string[]> {
  const valid = (keys ?? []).filter((key) => /^\/authors\/OL\d{1,12}A$/.test(key)).slice(0, 5);
  const names = await Promise.all(
    valid.map(async (key) => {
      const author = await getJson<{ name?: string }>(fetchFn, `${OPEN_LIBRARY}${key}.json`);
      return author?.name;
    }),
  );
  return cleanAuthors(names);
}

/** "/works/OL893414W" → "OL893414W"; anything else → null. */
function workId(key: string | null | undefined): string | null {
  const id = key?.split('/').pop() ?? '';
  return /^OL\d{1,12}W$/.test(id) ? id : null;
}

/** ISBN lookup: Open Library redirects /isbn/{isbn} to the edition. */
export async function openLibraryByIsbn(fetchFn: Fetch, isbn13: string): Promise<Candidate | null> {
  const edition = await getJson<OlEdition>(fetchFn, `${OPEN_LIBRARY}/isbn/${isbn13}.json`);
  const id = edition?.key?.split('/').pop() ?? '';
  if (!edition || !ID_PATTERNS.openlibrary.test(id)) return null;
  const record = await openLibraryDetails(fetchFn, id);
  return record ? toCandidate(record) : null;
}

// ---------------------------------------------------------------------------
// Google Books
// ---------------------------------------------------------------------------

interface GoogleVolume {
  id: string;
  volumeInfo?: {
    title?: string;
    subtitle?: string;
    authors?: string[];
    publisher?: string;
    publishedDate?: string;
    pageCount?: number;
    categories?: string[];
    industryIdentifiers?: { type: string; identifier: string }[];
    imageLinks?: { thumbnail?: string; smallThumbnail?: string };
  };
}

function googleUrl(path: string, params: Record<string, string>, key: string): string {
  const url = new URL(`${GOOGLE_BOOKS}${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  url.searchParams.set('key', key);
  return url.toString();
}

function googleCover(info: GoogleVolume['volumeInfo']): string | null {
  const link = info?.imageLinks?.thumbnail ?? info?.imageLinks?.smallThumbnail;
  return httpsUrl(link?.replace('&edge=curl', ''));
}

function googleRecord(volume: GoogleVolume): BookRecord | null {
  const info = volume.volumeInfo;
  const title = cleanText(info?.title, 300);
  if (!title || !ID_PATTERNS.googlebooks.test(volume.id)) return null;
  return {
    external_source: 'googlebooks',
    external_id: volume.id,
    work_id: null,
    title,
    authors: cleanAuthors(info?.authors),
    publisher: cleanText(info?.publisher, 200),
    published_year: parseYear(info?.publishedDate),
    pages: parsePages(info?.pageCount),
    isbn13: firstIsbn13(
      ['ISBN_13', 'ISBN_10'].flatMap((type) =>
        (info?.industryIdentifiers ?? []).filter((i) => i.type === type).map((i) => i.identifier),
      ),
    ),
    cover_url: googleCover(info),
    genres: mapGenres(info?.categories ?? []),
  };
}

export async function searchGoogleBooks(
  fetchFn: Fetch,
  query: string,
  lang: string,
  key: string,
  limit = 10,
): Promise<Candidate[]> {
  const url = googleUrl(
    '',
    { q: query, maxResults: String(limit), langRestrict: lang, printType: 'books' },
    key,
  );
  const data = await getJson<{ items?: GoogleVolume[] }>(fetchFn, url);
  return (data?.items ?? []).flatMap((volume) => {
    const record = googleRecord(volume);
    return record ? [toCandidate(record)] : [];
  });
}

export async function googleBooksByIsbn(
  fetchFn: Fetch,
  isbn13: string,
  key: string,
): Promise<Candidate | null> {
  const url = googleUrl('', { q: `isbn:${isbn13}`, maxResults: '1' }, key);
  const data = await getJson<{ items?: GoogleVolume[] }>(fetchFn, url);
  const record = data?.items?.[0] ? googleRecord(data.items[0]) : null;
  return record ? toCandidate(record) : null;
}

export async function googleBooksDetails(
  fetchFn: Fetch,
  id: string,
  key: string,
): Promise<BookRecord | null> {
  if (!ID_PATTERNS.googlebooks.test(id)) return null;
  const volume = await getJson<GoogleVolume>(fetchFn, googleUrl(`/${id}`, {}, key));
  return volume ? googleRecord(volume) : null;
}

// ---------------------------------------------------------------------------

export function toCandidate(record: BookRecord): Candidate {
  return {
    source: record.external_source,
    id: record.external_id,
    work: record.work_id,
    title: record.title,
    authors: record.authors,
    year: record.published_year,
    publisher: record.publisher,
    isbn13: record.isbn13,
    cover_url: record.cover_url,
  };
}

/**
 * Keeps the first of each book: later candidates of the same Open Library work, with the same
 * ISBN or with the same title and first author (any edition or year) are dropped.
 */
export function dedupeCandidates(candidates: readonly Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return candidates.filter((c) => {
    const keys = [
      c.work ? `work:${c.work}` : null,
      c.isbn13 ? `isbn:${c.isbn13}` : null,
      `ta:${matchKey(c.title, c.authors[0])}`,
    ].filter((k): k is string => !!k);
    if (keys.some((k) => seen.has(k))) return false;
    keys.forEach((k) => seen.add(k));
    return true;
  });
}
