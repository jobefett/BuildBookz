/**
 * The lookup-book flow without Deno or database specifics (tested with Vitest):
 *  - search: catalogue first for an ISBN, then Open Library, one hit per book; a title it does
 *    not know, in any language, is looked up on Wikidata and Wikipedia. Hits whose book is
 *    already stored say so.
 *  - preview: what Open Library says about a book nobody has here; nothing is stored.
 *  - editions: every printed edition of an Open Library work.
 *  - import: stores one edition. The same record or ISBN is returned as it is; an edition of a
 *    stored book (the same work, or the same title and first author) joins its story.
 *  - isbn: whose an ISBN is, asked while a reader describes their edition.
 *  - add_edition / edit_edition: an edition no source has, described by its owner; always of a
 *    book that was found. It can be corrected while only that reader has it. Without a picture of
 *    its own it may show the cover of another edition of the same book (`cover_of`).
 */
import { z } from 'npm:zod@4';

import { type Pixels, readCoverColors } from './colors.ts';
import type { GenreId } from './genres.ts';
import { matchKey, plain, slugCandidates, toIsbn13 } from './normalize.ts';
import {
  type BookPreview,
  type BookRecord,
  type Candidate,
  type Edition,
  type Fetch,
  OL_ID,
  WORK_ID,
  dedupeCandidates,
  mediumCover,
  openLibraryByIsbn,
  openLibraryCover,
  openLibraryDetails,
  openLibraryEditions,
  openLibraryPreview,
  searchOpenLibrary,
} from './sources.ts';
import {
  type AskWikimedia,
  type KnownTitle,
  type Mention,
  askWikidata,
  askWikipedia,
  titleKey,
} from './titles.ts';

/** Open Library pages are slow and get less relevant; ten pages are a hundred works. */
export const MAX_PAGE = 10;

/** Empty text means "not said". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

/** What a reader writes from their own copy. */
const editionFields = {
  title: z.string().trim().min(1).max(300),
  publisher: optionalText(200),
  year: z
    .number()
    .int()
    .min(1450)
    .refine((year) => year <= new Date().getFullYear() + 1)
    .nullish()
    .transform((value) => value ?? null),
  language: z
    .string()
    .regex(/^[a-z]{2,3}$/)
    .nullish()
    .transform((value) => value ?? null),
  pages: z
    .number()
    .int()
    .min(1)
    .max(99_999)
    .nullish()
    .transform((value) => value ?? null),
  isbn: optionalText(20)
    .refine((value) => !value || toIsbn13(value) !== null)
    .transform((value) => toIsbn13(value)),
};

const olId = z.string().regex(OL_ID);
/** An edition of the book, stored or in Open Library. */
const editionRef = z.union([z.object({ book: z.uuid() }), z.object({ id: olId })]);
/**
 * The edition whose cover the described one shows: null for none, left out when a correction
 * does not touch it. An edition is named, not a picture, so that the picture is of this book.
 */
const coverOf = editionRef.nullish();

export const requestSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('search'),
    query: z.string().trim().min(2).max(200),
    lang: z.enum(['sr', 'en']).default('sr'),
    page: z.number().int().min(1).max(MAX_PAGE).default(1),
  }),
  z.object({ action: z.literal('editions'), work: z.string().regex(WORK_ID) }),
  z.object({ action: z.literal('preview'), id: olId }),
  z.object({ action: z.literal('import'), id: olId }),
  z.object({
    action: z.literal('isbn'),
    isbn: z
      .string()
      .max(20)
      .refine((value) => toIsbn13(value) !== null)
      .transform((value) => toIsbn13(value) as string),
    /** The book the reader is describing: stored, or only found outside. */
    book: z.uuid().nullish(),
    work: z.string().regex(WORK_ID).nullish(),
  }),
  z.object({
    action: z.literal('add_edition'),
    /** An edition of the book, stored or found outside (then it is stored first). */
    base: editionRef,
    cover_of: coverOf,
    ...editionFields,
  }),
  z.object({
    action: z.literal('edit_edition'),
    book: z.uuid(),
    cover_of: coverOf,
    ...editionFields,
  }),
]);

export type LookupRequest = z.infer<typeof requestSchema>;
export type AddEdition = Extract<LookupRequest, { action: 'add_edition' }>;
export type EditEdition = Extract<LookupRequest, { action: 'edit_edition' }>;
type EditionValues = Omit<EditEdition, 'action' | 'book' | 'cover_of'>;
type CoverOf = NonNullable<EditEdition['cover_of']>;

export interface StoredBook {
  id: string;
  slug: string;
  isbn13: string | null;
  external_source: string;
  external_id: string | null;
  work_id: string | null;
  /** public.book_match_key(title, first author) */
  match_key: string;
  /** The first stored edition of the same book (its own id for that one). */
  story_id: string;
}

/** A stored edition with what its other editions share or are compared by. */
export interface StoredEdition extends StoredBook {
  title: string;
  work_title: string | null;
  authors: string[];
  genres: string[];
  first_year: number | null;
  publisher: string | null;
  published_year: number | null;
  language: string | null;
  cover_url: string | null;
}

/** A title and first author to look up by public.book_match_key(). */
export interface TitleAuthor {
  title: string;
  author: string | null;
}

/** A row for the books table. */
export interface NewBook extends Omit<BookRecord, 'genres'> {
  slug: string;
  genres: (GenreId | string)[];
  /** The stored book this is an edition of; null for the first edition of a new one. */
  story_id: string | null;
  /** The reader who described the edition, or null for one from a source. */
  added_by: string | null;
  /** The reader chose `other_cover_url` to be shown; otherwise it only gives its shade. */
  other_cover_shown: boolean;
  /** The main and accent colour of either cover; both null when the image could not be read. */
  cover_c1: string | null;
  cover_c2: string | null;
}

/** A cover of another edition with its colours, as the books table keeps it. */
type OtherCover = Pick<NewBook, 'other_cover_url' | 'other_cover_shown' | 'cover_c1' | 'cover_c2'>;
/** None chosen: the database takes the shade of a stored edition, if any has a cover. */
const NO_OTHER_COVER: OtherCover = {
  other_cover_url: null,
  other_cover_shown: false,
  cover_c1: null,
  cover_c2: null,
};

/** The part of an edition its reader may correct. */
export type EditionChange = Pick<
  NewBook,
  'title' | 'publisher' | 'published_year' | 'language' | 'pages' | 'isbn13'
> &
  Partial<OtherCover>;

/** What the function needs from the database (service role). */
export interface BookStore {
  findByExternal(ids: string[]): Promise<StoredBook[]>;
  findByIsbn(isbns: string[]): Promise<StoredBook[]>;
  /** Stored editions of these works, oldest first. */
  findByWork(works: string[]): Promise<StoredBook[]>;
  /** Stored books with the same title and first author, oldest first. */
  matchBooks(items: TitleAuthor[]): Promise<StoredBook[]>;
  byId(id: string): Promise<StoredEdition | null>;
  editionsOf(story: string): Promise<StoredEdition[]>;
  takenSlugs(slugs: string[]): Promise<Set<string>>;
  /** Null when a unique constraint was hit (another request stored it first). */
  insert(book: NewBook): Promise<StoredBook | null>;
  /** False when another edition has the ISBN. */
  update(id: string, change: EditionChange): Promise<boolean>;
  mayCorrect(book: string, reader: string): Promise<boolean>;
  /** What was remembered of a title: undefined when it was never (or long ago) asked. */
  knownTitle(key: string): Promise<KnownTitle | null | undefined>;
  rememberTitle(key: string, known: KnownTitle | null): Promise<void>;
}

export interface LookupDeps {
  fetch: Fetch;
  /** Wikidata and Wikipedia. */
  wikimedia: AskWikimedia;
  store: BookStore;
  /** Turns a JPEG into pixels (a library the pure modules do not import). */
  decodeJpeg: (jpeg: Uint8Array) => Pixels;
}

/** A candidate with the stored edition of the same book (slug and id), if any. */
export type SearchHit = Candidate & {
  slug: string | null;
  book_id: string | null;
  story_id: string | null;
  /** The title the reader typed, when the hit carries it nowhere (Wikidata or Wikipedia knew). */
  known_as: string | null;
};

/** One page of search results; `hasMore` when the next page has more. */
export interface SearchPage {
  results: SearchHit[];
  hasMore: boolean;
}

export const PAGE_SIZE = 10;

export async function search(
  deps: LookupDeps,
  query: string,
  lang: string,
  page = 1,
): Promise<SearchPage> {
  const isbn = toIsbn13(query);
  if (isbn) {
    const found = page === 1 ? await searchIsbn(deps, isbn) : [];
    return { results: await markStored(deps.store, found), hasMore: false };
  }
  const asked = searchOpenLibrary(deps.fetch, query, lang, page, PAGE_SIZE).catch(() => null);
  const [found, known] = await Promise.all([
    asked,
    page === 1
      ? bookKnownAs(deps, query, lang, asked).catch((error) => {
          console.warn('lookup-book could not look up a title', error);
          return null;
        })
      : null,
  ]);
  if (!found && !known) throw new LookupError('upstream');
  const candidates = dedupeCandidates([...(known ? [known] : []), ...(found?.candidates ?? [])]);
  // the reader typed a title the hit does not carry: say why it is there
  const typed = plain(query);
  const knownAs =
    known && ![known.title, known.original_title].some((title) => plain(title ?? '') === typed)
      ? query.trim().replace(/^./u, (first) => first.toUpperCase())
      : null;
  const hits = await markStored(deps.store, candidates);
  const first = knownAs ? hits.find((hit) => hit.id === known?.id) : undefined;
  if (first) {
    first.known_as = knownAs;
    // the catalogue may have the book under the typed title only, not linked to the work
    const author = first.authors[0] ?? null;
    const stored = first.story_id
      ? undefined
      : (await deps.store.matchBooks([{ title: query, author }]))[0];
    if (stored) {
      Object.assign(first, { slug: stored.slug, book_id: stored.id, story_id: stored.story_id });
    }
  }
  return {
    results: hits,
    hasMore: page < MAX_PAGE && page * PAGE_SIZE < (found?.total ?? 0),
  };
}

async function searchIsbn(deps: LookupDeps, isbn: string): Promise<Candidate[]> {
  const local = await deps.store.findByIsbn([isbn]);
  if (local.length) return [];
  const found = await openLibraryByIsbn(deps.fetch, isbn).catch(() => null);
  return found ? [found] : [];
}

/**
 * The book a title in another language belongs to, as Open Library has it. Wikidata is asked
 * first; Wikipedia only when Open Library found nothing that carries the typed words either.
 * Null also for a title Open Library knows itself.
 */
async function bookKnownAs(
  deps: LookupDeps,
  query: string,
  lang: string,
  asked: Promise<{ candidates: Candidate[] } | null>,
): Promise<Candidate | null> {
  const { store } = deps;
  const key = titleKey(query);
  if (key.length < 3) return null;
  let known = await store.knownTitle(key);
  if (known === undefined) {
    known = await askWikidata(deps.wikimedia, query);
    if (!known) {
      const found = await asked;
      // it does not answer: the title is looked up again next time
      if (!found) return null;
      const book = found.candidates.some((c) => carries(c, query))
        ? null
        : await mentionedBook(deps, query, lang);
      const author = book?.authors[0];
      const title = book?.original_title ?? book?.title;
      await store.rememberTitle(key, title && author ? { original_title: title, author } : null);
      return book;
    }
    await store.rememberTitle(key, known);
  }
  if (!known || plain(known.original_title) === plain(query)) return null;

  const { original_title, author } = known;
  const text = `${original_title} ${author}`;
  const { candidates } = await searchOpenLibrary(deps.fetch, text, lang, 1, 5);
  const byAuthor = candidates.filter((c) =>
    c.authors.some((name) => plain(name) === plain(author)),
  );
  return (
    byAuthor.find((c) => isCalled(c, original_title)) ??
    byAuthor[0] ??
    // a name in another script ("Михаил Булгаков"): only a work many publishers printed
    candidates.find((c) => (c.editions ?? 0) >= 20) ??
    null
  );
}

const titlesOf = (c: Candidate) => [c.title, c.original_title ?? ''].map(plain);
const isCalled = (c: Candidate, title: string) => titlesOf(c).includes(plain(title));
/** Every typed word is in the hit's titles or authors. */
const carries = (c: Candidate, query: string) => {
  const words = [...titlesOf(c), ...c.authors.map(plain)].join(' ').split(' ');
  return plain(query)
    .split(' ')
    .every((word) => words.includes(word));
};
const mostPrinted = (a: Candidate, b: Candidate) => (b.editions ?? 0) - (a.editions ?? 0);

/** Questions to Open Library about one title that Wikipedia mentions. */
const MENTIONS_CHECKED = 3;

/** The book a Wikipedia article means by the typed title, when Open Library has it. */
async function mentionedBook(
  deps: LookupDeps,
  query: string,
  lang: string,
): Promise<Candidate | null> {
  let left = MENTIONS_CHECKED;
  const checked = new Set<string>();
  for (const round of [0, 1] as const) {
    for (const mention of await askWikipedia(deps.wikimedia, query, round)) {
      const key = plain(mention.original ?? `${mention.names.join(' ')} ${mention.year}`);
      if (checked.has(key)) continue;
      if (!left--) return null;
      checked.add(key);
      const book = await bookOf(deps.fetch, mention, query, lang);
      if (book) return book;
    }
  }
  return null;
}

/**
 * The work a mention means: the one with the title in brackets; or, when the article gives only
 * the author and the year, that author's work of that year which shares a word with the typed
 * title ("Crveni Mars", 1992 → "Red Mars").
 */
async function bookOf(
  fetchFn: Fetch,
  { original, year, names }: Mention,
  query: string,
  lang: string,
): Promise<Candidate | null> {
  const apart = (c: Candidate) => (year && c.first_year ? Math.abs(c.first_year - year) : 99);
  const wrote = (c: Candidate, name: string) => c.authors.some((a) => plain(a) === plain(name));
  if (original) {
    const text = `title:"${plain(original)}"`;
    const { candidates } = await searchOpenLibrary(fetchFn, text, lang, 1, 5);
    return (
      candidates
        .filter((c) => isCalled(c, original) && c.authors.length)
        .filter(
          (c) =>
            apart(c) <= 2 ||
            names.some((name) => wrote(c, name)) ||
            // nothing else to go by: only a title of several words that many publishers printed
            (!year && plain(original).includes(' ') && (c.editions ?? 0) >= 10),
        )
        .sort(mostPrinted)[0] ?? null
    );
  }
  const words = titleKey(query)
    .split(' ')
    .filter((word) => word.length > 2);
  const name = names[0];
  if (!words.length || !name) return null;
  const text = `author:"${plain(name)}" (${words.join(' OR ')})`;
  const { candidates } = await searchOpenLibrary(fetchFn, text, lang, 1, 10);
  return (
    candidates
      .filter((c) => apart(c) <= 1 && wrote(c, name))
      .filter((c) => titlesOf(c).some((title) => words.some((w) => title.split(' ').includes(w))))
      .sort((a, b) => apart(a) - apart(b) || mostPrinted(a, b))[0] ?? null
  );
}

/**
 * Adds the stored edition of the same book: the same record, the same ISBN, the same Open
 * Library work, or the same title and first author.
 */
export async function markStored(store: BookStore, candidates: Candidate[]): Promise<SearchHit[]> {
  if (!candidates.length) return [];
  const texts = (values: (string | null)[]) => values.filter((value): value is string => !!value);
  const [byId, byIsbn, byWork, byTitle] = await Promise.all([
    store.findByExternal(candidates.map((c) => c.id)),
    store.findByIsbn(texts(candidates.map((c) => c.isbn13))),
    store.findByWork(texts(candidates.map((c) => c.work))),
    store.matchBooks(candidates.map(titleAuthor)),
  ]);
  return candidates.map((c) => {
    const key = matchKey(c.title, c.authors[0]);
    const stored =
      byId.find((b) => b.external_id === c.id) ??
      (c.isbn13 ? byIsbn.find((b) => b.isbn13 === c.isbn13) : undefined) ??
      (c.work ? byWork.find((b) => b.work_id === c.work) : undefined) ??
      byTitle.find((b) => b.match_key === key);
    return {
      ...c,
      slug: stored?.slug ?? null,
      book_id: stored?.id ?? null,
      story_id: stored?.story_id ?? null,
      known_as: null,
    };
  });
}

const titleAuthor = (book: { title: string; authors: string[] }): TitleAuthor => ({
  title: book.title,
  author: book.authors[0] ?? null,
});

export async function editions(deps: LookupDeps, work: string): Promise<Edition[]> {
  return openLibraryEditions(deps.fetch, work).catch(() => {
    throw new LookupError('upstream');
  });
}

/** What Open Library says about a book, before anything is stored. */
export async function preview(deps: LookupDeps, id: string): Promise<BookPreview> {
  const book = await openLibraryPreview(deps.fetch, id).catch(() => {
    throw new LookupError('upstream');
  });
  if (!book) throw new LookupError('not_found');
  return book;
}

/** The stored book this record is an edition of, if any. */
async function storyOf(store: BookStore, record: BookRecord): Promise<StoredEdition | null> {
  const same =
    (record.work_id ? (await store.findByWork([record.work_id]))[0] : undefined) ??
    (await store.matchBooks([titleAuthor(record)]))[0];
  return same ? store.byId(same.story_id) : null;
}

export async function importBook(deps: LookupDeps, id: string): Promise<SavedBook> {
  const existing = (await deps.store.findByExternal([id]))[0];
  if (existing) return pick(existing);

  let record: BookRecord | null;
  try {
    record = await openLibraryDetails(deps.fetch, id);
  } catch {
    throw new LookupError('upstream');
  }
  if (!record) throw new LookupError('not_found');

  const sameIsbn = async () =>
    record.isbn13 ? (await deps.store.findByIsbn([record.isbn13]))[0] : undefined;
  const twin = await sameIsbn();
  if (twin) return pick(twin);
  const story = await storyOf(deps.store, record);
  // a work names no edition: any stored one will do
  if (story && WORK_ID.test(id)) return pick(story);

  return insert(
    deps.store,
    {
      ...record,
      ...(await colorsOf(deps, record.cover_url ?? record.other_cover_url)),
      other_cover_shown: false,
      ...(story ? shared(story) : {}),
      work_id: record.work_id ?? story?.work_id ?? null,
      work_title: record.work_title ?? story?.work_title ?? null,
      story_id: story?.id ?? null,
      added_by: null,
    },
    async () => (await deps.store.findByExternal([id]))[0] ?? (await sameIsbn()),
  );
}

async function colorsOf(
  { fetch, decodeJpeg }: LookupDeps,
  cover: string | null,
): Promise<Pick<NewBook, 'cover_c1' | 'cover_c2'>> {
  const colors = await readCoverColors(fetch, decodeJpeg, cover ? mediumCover(cover) : null);
  return { cover_c1: colors?.c1 ?? null, cover_c2: colors?.c2 ?? null };
}

/** The cover of another edition of the book, chosen by the reader who described this one. */
async function otherCover(deps: LookupDeps, story: string, of: CoverOf): Promise<OtherCover> {
  let url: string | null = null;
  if ('book' in of) {
    const edition = await deps.store.byId(of.book);
    if (edition?.story_id === story) url = edition.cover_url;
  } else {
    const [cover, editions] = await Promise.all([
      openLibraryCover(deps.fetch, of.id).catch(() => {
        throw new LookupError('upstream');
      }),
      deps.store.editionsOf(story),
    ]);
    const works = new Set(editions.map((edition) => edition.work_id));
    if (cover?.works.some((work) => works.has(work))) url = cover.url;
  }
  if (!url) throw new LookupError('not_found');
  return { other_cover_url: url, other_cover_shown: true, ...(await colorsOf(deps, url)) };
}

/** What every edition takes from its book, so that lists and comparisons agree. */
const shared = (story: StoredEdition) => ({
  authors: story.authors,
  genres: story.genres,
  first_year: story.first_year,
});

/** Stores a book under a free slug; `raced` finds the one a parallel request stored first. */
async function insert(
  store: BookStore,
  book: Omit<NewBook, 'slug'>,
  raced: () => Promise<StoredBook | undefined>,
): Promise<SavedBook> {
  // two tries: a parallel import of the same book or a slug taken in between
  for (let attempt = 0; attempt < 2; attempt++) {
    const candidates = slugCandidates(
      book.title,
      book.authors,
      book.published_year,
      book.story_id !== null,
    );
    const taken = await store.takenSlugs(candidates);
    const slug = candidates.find((s) => !taken.has(s));
    if (!slug) throw new LookupError('conflict');
    const inserted = await store.insert({ ...book, slug });
    if (inserted) return pick(inserted);
    const other = await raced();
    if (other) return pick(other);
  }
  throw new LookupError('conflict');
}

/** Whose an ISBN is: nobody's we know, an edition of the described book, or another book's. */
export interface IsbnAnswer {
  match: 'none' | 'same' | 'other';
  /** The edition: stored (`book_id`), or in Open Library (`id`). */
  edition: {
    id: string | null;
    book_id: string | null;
    title: string;
    publisher: string | null;
    year: number | null;
  } | null;
}

export async function whoseIsbn(
  deps: LookupDeps,
  isbn: string,
  book: string | null | undefined,
  work: string | null | undefined,
): Promise<IsbnAnswer> {
  const base = book ? await deps.store.byId(book) : null;
  const works = [work, base?.work_id].filter(Boolean);
  const same = (other: { story?: string; work: string | null }) =>
    (!!base && other.story === base.story_id) || (!!other.work && works.includes(other.work));

  const stored = (await deps.store.findByIsbn([isbn]))[0];
  const local = stored ? await deps.store.byId(stored.id) : null;
  if (local) {
    return {
      match: same({ story: local.story_id, work: local.work_id }) ? 'same' : 'other',
      edition: { id: null, book_id: local.id, ...described(local) },
    };
  }
  const found = await openLibraryByIsbn(deps.fetch, isbn).catch(() => null);
  if (!found) return { match: 'none', edition: null };
  return {
    match: same({ work: found.work }) ? 'same' : 'other',
    edition: {
      id: found.id,
      book_id: null,
      title: found.title,
      publisher: found.publisher,
      year: found.year,
    },
  };
}

const described = (book: StoredEdition) => ({
  title: book.title,
  publisher: book.publisher,
  year: book.published_year,
});

/**
 * An edition with the same ISBN, or one of the same book that says the same about itself; null
 * when the described edition is new.
 */
async function twinOf(
  store: BookStore,
  story: string,
  values: EditionValues,
  except: string | null = null,
): Promise<{ code: 'exists' | 'other_book'; book: StoredEdition } | null> {
  const sameIsbn = values.isbn ? (await store.findByIsbn([values.isbn]))[0] : undefined;
  if (sameIsbn && sameIsbn.id !== except) {
    const book = await store.byId(sameIsbn.id);
    if (book) return { code: book.story_id === story ? 'exists' : 'other_book', book };
  }
  const book = (await store.editionsOf(story)).find(
    (other) =>
      other.id !== except &&
      (!values.isbn || !other.isbn13) &&
      other.published_year === values.year &&
      (other.language === values.language || !other.language || !values.language) &&
      plain(other.title) === plain(values.title) &&
      plain(other.publisher ?? '') === plain(values.publisher ?? ''),
  );
  return book ? { code: 'exists', book } : null;
}

const editionChange = (values: EditionValues): EditionChange => ({
  title: values.title.replace(/\s+/g, ' '),
  publisher: values.publisher?.replace(/\s+/g, ' ') ?? null,
  published_year: values.year,
  language: values.language,
  pages: values.pages,
  isbn13: values.isbn,
});

export async function addEdition(
  deps: LookupDeps,
  reader: string,
  request: AddEdition,
): Promise<SavedBook> {
  const { store } = deps;
  const from =
    'book' in request.base ? request.base.book : (await importBook(deps, request.base.id)).id;
  const base = await store.byId(from);
  const story = base && (await store.byId(base.story_id));
  if (!story) throw new LookupError('not_found');

  const twin = await twinOf(store, story.id, request);
  if (twin) throw new LookupError(twin.code, twin.book);
  const { cover_of } = request;
  return insert(
    store,
    {
      ...editionChange(request),
      ...(cover_of ? await otherCover(deps, story.id, cover_of) : NO_OTHER_COVER),
      ...shared(story),
      external_source: 'manual',
      external_id: null,
      work_id: base.work_id ?? story.work_id,
      work_title: story.work_title ?? story.title,
      story_id: story.id,
      added_by: reader,
      series: null,
      cover_url: null,
    },
    async () => (request.isbn ? (await store.findByIsbn([request.isbn]))[0] : undefined),
  );
}

export async function editEdition(
  deps: LookupDeps,
  reader: string,
  request: EditEdition,
): Promise<SavedBook> {
  const { store } = deps;
  const book = await store.byId(request.book);
  if (!book) throw new LookupError('not_found');
  if (!(await store.mayCorrect(book.id, reader))) throw new LookupError('not_yours');
  const twin = await twinOf(store, book.story_id, request, book.id);
  if (twin) throw new LookupError(twin.code, twin.book);
  const { cover_of } = request;
  const change = {
    ...editionChange(request),
    ...(cover_of ? await otherCover(deps, book.story_id, cover_of) : null),
    ...(cover_of === null ? NO_OTHER_COVER : null),
  };
  if (!(await store.update(book.id, change))) throw new LookupError('conflict');
  return pick(book);
}

export interface SavedBook {
  id: string;
  slug: string;
}

const pick = (book: StoredBook): SavedBook => ({ id: book.id, slug: book.slug });

export type LookupErrorCode =
  'upstream' | 'not_found' | 'conflict' | 'exists' | 'other_book' | 'not_yours';

export class LookupError extends Error {
  /** The edition in the way (`exists`, `other_book`), as the browser shows it. */
  readonly edition: IsbnAnswer['edition'];

  constructor(
    readonly code: LookupErrorCode,
    book?: StoredEdition,
  ) {
    super(code);
    this.edition = book ? { id: null, book_id: book.id, ...described(book) } : null;
  }
}
