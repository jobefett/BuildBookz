/**
 * Open Library: search returns light candidates (one per work), `editions` every printed edition
 * of a work, `details` the full record of one edition. Every function takes `fetch` so tests can
 * replace the network.
 */
import { mapGenres, type GenreId } from './genres.ts';
import {
  cleanAuthors,
  cleanDescription,
  cleanSeries,
  cleanText,
  firstIsbn13,
  languageCode,
  loose,
  matchKey,
  parsePages,
  parseYear,
  plain,
  spellingsOf,
} from './normalize.ts';

export type Fetch = typeof fetch;

/** One printed edition of a work, as the reader chooses it from a list. */
export interface Edition {
  source: 'openlibrary';
  /** The Open Library edition (M). */
  id: string;
  title: string;
  /** ISO 639 code, or null when the source does not say. */
  language: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  isbn13: string | null;
  cover_url: string | null;
}

/** One search hit, shown to the reader before anything is stored. */
export interface Candidate extends Omit<Edition, 'pages'> {
  /** The Open Library work the hit belongs to. */
  work: string | null;
  authors: string[];
  /** The year the work was first published. */
  first_year: number | null;
  /** The work's own title, when this edition is called differently. */
  original_title: string | null;
  /** How many editions Open Library knows (audio and electronic ones too). */
  editions: number | null;
  /** The reader searched by ISBN: this is exactly the edition they mean. */
  exact: boolean;
}

/** What the books table needs to know about an edition, except its slug and story. */
export interface BookRecord {
  external_source: 'openlibrary' | 'manual';
  external_id: string | null;
  /** The Open Library work. */
  work_id: string | null;
  title: string;
  /** The title Open Library gives the work, in whatever language that is. */
  work_title: string | null;
  authors: string[];
  publisher: string | null;
  published_year: number | null;
  first_year: number | null;
  language: string | null;
  series: string | null;
  pages: number | null;
  isbn13: string | null;
  cover_url: string | null;
  /** For an edition without a cover: the work's, a picture of some other edition. */
  other_cover_url: string | null;
  genres: GenreId[];
}

/** What a reader sees about a book before anybody has it here. */
export interface BookPreview extends Omit<BookRecord, 'other_cover_url'> {
  /** What Open Library says about the book, in whatever language that is. */
  description: string | null;
}

export const OPEN_LIBRARY = 'https://openlibrary.org';
const OL_COVERS = 'https://covers.openlibrary.org/b/id';
const TIMEOUT_MS = 6000;
/** A classic has a thousand editions in one answer. */
const EDITIONS_TIMEOUT_MS = 15_000;
const EDITIONS_ASKED = 1000;
/** Editions handed to the browser, those with a cover first. */
const EDITIONS_KEPT = 600;

/** Valid Open Library ids (edition or work), so nothing else ever reaches a URL we build. */
export const OL_ID = /^OL\d{1,12}[MW]$/;
export const WORK_ID = /^OL\d{1,12}W$/;

/** The lookup-book function identifies itself, as Open Library asks API clients to do. */
const AGENT = 'BuildBookz/1.0 (lookup-book)';

export async function getJson<T>(
  fetchFn: Fetch,
  url: string,
  { timeout = TIMEOUT_MS, agent = AGENT }: { timeout?: number; agent?: string } = {},
): Promise<T | null> {
  const response = await fetchFn(url, {
    headers: { 'User-Agent': agent, Accept: 'application/json' },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeout),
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

interface OlSearchDoc {
  key: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  edition_count?: number;
  language?: string[];
  editions?: {
    docs?: {
      key: string;
      title?: string;
      cover_i?: number;
      isbn?: string[];
      publisher?: string[];
      publish_year?: number[];
      language?: string[];
    }[];
  };
}

const OL_FIELDS = [
  'key',
  'title',
  'author_name',
  'first_publish_year',
  'cover_i',
  'edition_count',
  'language',
  'editions',
  'editions.key',
  'editions.title',
  'editions.cover_i',
  'editions.isbn',
  'editions.publisher',
  'editions.publish_year',
  'editions.language',
].join(',');

/** One page of an Open Library search and how many works match in total. */
export interface OlSearchPage {
  candidates: Candidate[];
  total: number;
}

/** What a reader typed as a question to Open Library, which knows accents but not "dj" for "đ". */
export function typedQuery(text: string): string {
  const spelled = spellingsOf(text);
  if (spelled.length === 1) return text;
  return spelled.map((each) => `(${each.replace(/[()"\\]/g, ' ').trim()})`).join(' OR ');
}

/**
 * Title/author search; each work is represented by its best edition for the language.
 * `page` starts at 1; `typed` is what the reader typed, when the question says more.
 */
export async function searchOpenLibrary(
  fetchFn: Fetch,
  query: string,
  lang: string,
  page = 1,
  limit = 10,
  typed = query,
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
  return { candidates: docs.flatMap((doc) => olCandidate(doc, typed, lang)), total };
}

/**
 * Open Library names some edition for every work, for a book without a Serbian one perhaps a
 * Korean one. An edition stands for its work only when the reader can expect it: it is in their
 * language or in English (or in one nobody named, called like the work), or it is the one whose
 * title they typed. Otherwise the hit is the work itself: its title and cover, no publisher and
 * year.
 */
function olCandidate(doc: OlSearchDoc, query: string, lang: string): Candidate[] {
  const found = doc.editions?.docs?.[0];
  const spoken = languageCode(found?.language?.[0]);
  const words = loose(query).split(' ');
  const typed =
    words.every((word) => loose(found?.title ?? '').includes(word)) &&
    !words.every((word) => loose(doc.title ?? '').includes(word));
  // some Chinese editions say they are English
  const legible = /[\p{Script=Latin}\p{Script=Cyrillic}\d]/u.test(found?.title ?? '');
  const expected = spoken
    ? legible && (spoken === lang || spoken === 'en')
    : plain(found?.title ?? '').startsWith(plain(doc.title ?? ''));
  const fits = expected || typed || doc.edition_count === 1;
  const edition = found && fits ? found : null;

  const id = (edition?.key ?? doc.key).split('/').pop() ?? '';
  const title = cleanText(edition?.title ?? doc.title, 300);
  const workTitle = cleanText(doc.title, 300);
  if (!title || !OL_ID.test(id)) return [];
  return [
    {
      source: 'openlibrary',
      id,
      work: workId(doc.key),
      title,
      authors: cleanAuthors(doc.author_name),
      year: parseYear(edition?.publish_year?.[0]),
      publisher: cleanText(edition?.publisher?.[0], 200),
      isbn13: firstIsbn13(edition?.isbn),
      language: edition ? spoken : null,
      cover_url: olCover(edition?.cover_i ?? doc.cover_i, 'M'),
      first_year: parseYear(doc.first_publish_year),
      original_title: workTitle && plain(workTitle) !== plain(title) ? workTitle : null,
      editions: doc.edition_count && doc.edition_count > 0 ? doc.edition_count : null,
      exact: false,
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
  languages?: { key: string }[];
  series?: string[];
  physical_format?: string;
}

interface OlWork {
  key: string;
  title?: string;
  authors?: { author?: { key: string } }[];
  subjects?: string[];
  covers?: number[];
  first_publish_date?: string;
  description?: string | { value?: string };
}

/** Recordings and electronic books: nothing that stands on a shelf. */
const NOT_PAPER =
  /audio|mp3|\bcds?\b|e-?books?\b|epub|kindle|electronic|digital|cassette|microform|sound recording/i;
const AUDIO_PUBLISHER = /audible|blackstone audio|brilliance|recorded books|books on tape/i;

/**
 * Every printed edition of a work, one per ISBN (without one: per publisher, year and title),
 * those with a cover first, the newest first.
 */
export async function openLibraryEditions(fetchFn: Fetch, work: string): Promise<Edition[]> {
  if (!WORK_ID.test(work)) return [];
  const url = `${OPEN_LIBRARY}/works/${work}/editions.json?limit=${EDITIONS_ASKED}`;
  const data = await getJson<{ entries?: OlEdition[] }>(fetchFn, url, {
    timeout: EDITIONS_TIMEOUT_MS,
  });
  const seen = new Set<string>();
  return (data?.entries ?? [])
    .flatMap((entry): Edition[] => {
      const id = entry.key?.split('/').pop() ?? '';
      const title = cleanText(entry.title, 300);
      const publisher = cleanText(entry.publishers?.[0], 200);
      if (!title || !OL_ID.test(id)) return [];
      if (NOT_PAPER.test(`${entry.physical_format ?? ''} ${title} ${entry.subtitle ?? ''}`)) {
        return [];
      }
      if (AUDIO_PUBLISHER.test(publisher ?? '')) return [];
      const year = parseYear(entry.publish_date);
      const isbn13 = firstIsbn13([...(entry.isbn_13 ?? []), ...(entry.isbn_10 ?? [])]);
      const key = isbn13 ?? `${plain(publisher ?? '')}|${year ?? ''}|${plain(title)}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          source: 'openlibrary',
          id,
          title,
          language: languageCode(entry.languages?.[0]?.key),
          publisher,
          year,
          pages: parsePages(entry.number_of_pages),
          isbn13,
          cover_url: olCover(entry.covers?.[0], 'M'),
        },
      ];
    })
    .sort((a, b) => Number(!!b.cover_url) - Number(!!a.cover_url) || (b.year ?? 0) - (a.year ?? 0))
    .slice(0, EDITIONS_KEPT);
}

/** The year a work was first published, from the search index (the work itself seldom has it). */
async function firstYear(fetchFn: Fetch, work: string | null): Promise<number | null> {
  if (!work) return null;
  const url = new URL(`${OPEN_LIBRARY}/search.json`);
  url.searchParams.set('q', `key:/works/${work}`);
  url.searchParams.set('fields', 'first_publish_year');
  url.searchParams.set('limit', '1');
  const data = await getJson<{ docs?: OlSearchDoc[] }>(fetchFn, url.toString()).catch(() => null);
  return parseYear(data?.docs?.[0]?.first_publish_year);
}

/**
 * The edition (M) or work (W) with author names and subjects resolved. An edition without a
 * cover of its own gets none; the work's, a picture of another edition, is told apart.
 */
export async function openLibraryDetails(fetchFn: Fetch, id: string): Promise<BookRecord | null> {
  return (await readRecord(fetchFn, id))?.record ?? null;
}

/** The same with a description, and with the work's cover in place of a missing one. */
export async function openLibraryPreview(fetchFn: Fetch, id: string): Promise<BookPreview | null> {
  const found = await readRecord(fetchFn, id);
  if (!found) return null;
  const { other_cover_url, ...record } = found.record;
  const { description } = found.work ?? {};
  return {
    ...record,
    cover_url: record.cover_url ?? other_cover_url,
    description: cleanDescription(
      typeof description === 'string' ? description : description?.value,
    ),
  };
}

/** The large cover of an edition and the works it belongs to; null for an unknown edition. */
export async function openLibraryCover(
  fetchFn: Fetch,
  id: string,
): Promise<{ url: string | null; works: string[] } | null> {
  if (!OL_ID.test(id) || id.endsWith('W')) return null;
  const edition = await getJson<OlEdition>(fetchFn, `${OPEN_LIBRARY}/books/${id}.json`);
  if (!edition) return null;
  return {
    url: olCover(edition.covers?.[0]),
    works: (edition.works ?? []).flatMap(({ key }) => workId(key) ?? []),
  };
}

async function readRecord(
  fetchFn: Fetch,
  id: string,
): Promise<{ record: BookRecord; work: OlWork | null } | null> {
  if (!OL_ID.test(id)) return null;
  const isWork = id.endsWith('W');
  const edition = isWork
    ? null
    : await getJson<OlEdition>(fetchFn, `${OPEN_LIBRARY}/books/${id}.json`);
  if (!isWork && !edition) return null;

  const workKey = isWork ? `/works/${id}` : edition?.works?.[0]?.key;
  const [work, first] = await Promise.all([
    workKey ? getJson<OlWork>(fetchFn, `${OPEN_LIBRARY}${workKey}.json`) : null,
    firstYear(fetchFn, workId(workKey)),
  ]);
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
  const cover = olCover((edition ?? work)?.covers?.[0]);
  const record: BookRecord = {
    external_source: 'openlibrary',
    external_id: id,
    work_id: workId(workKey),
    title,
    work_title: cleanText(work?.title, 300),
    authors,
    publisher: cleanText(edition?.publishers?.[0], 200),
    published_year: parseYear(edition?.publish_date),
    first_year: first ?? parseYear(work?.first_publish_date),
    language: languageCode(edition?.languages?.[0]?.key),
    series: cleanSeries(edition?.series),
    pages: parsePages(edition?.number_of_pages),
    isbn13: firstIsbn13([...(edition?.isbn_13 ?? []), ...(edition?.isbn_10 ?? [])]),
    cover_url: cover,
    // Open Library marks a removed cover with -1
    other_cover_url: cover ? null : olCover(work?.covers?.find((number) => number > 0)),
    genres: mapGenres([...(work?.subjects ?? []), ...(edition?.subjects ?? [])]),
  };
  return { record, work };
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
  return WORK_ID.test(id) ? id : null;
}

/** ISBN lookup: Open Library redirects /isbn/{isbn} to the edition. */
export async function openLibraryByIsbn(fetchFn: Fetch, isbn13: string): Promise<Candidate | null> {
  const edition = await getJson<OlEdition>(fetchFn, `${OPEN_LIBRARY}/isbn/${isbn13}.json`);
  const id = edition?.key?.split('/').pop() ?? '';
  if (!edition || !OL_ID.test(id)) return null;
  const record = await openLibraryDetails(fetchFn, id);
  if (!record) return null;
  return {
    source: 'openlibrary',
    id,
    work: record.work_id,
    title: record.title,
    authors: record.authors,
    year: record.published_year,
    publisher: record.publisher,
    isbn13: record.isbn13 ?? isbn13,
    language: record.language,
    cover_url: record.cover_url,
    first_year: record.first_year,
    original_title: null,
    editions: null,
    exact: true,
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
