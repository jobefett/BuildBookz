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
 * What costs something (a question to another site, a new row) is counted first (limits.ts).
 */
import { z } from 'npm:zod@4';

import { type Pixels, readCoverColors } from './colors.ts';
import type { GenreId } from './genres.ts';
import type { Use } from './limits.ts';
import { matchKey, plain, slugCandidates, spellingsOf, toIsbn13 } from './normalize.ts';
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
  typedQuery,
} from './sources.ts';
import {
  type AskWikimedia,
  type KnownTitle,
  type Mention,
  amongWorksBy,
  askWikipedia,
  isAccented,
  namedAlike,
  namedSo,
  titleKey,
  typedKey,
  withAccents,
  writerAmong,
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
  /** Counts one use by the reader, or returns the seconds they have to wait. */
  count: (use: Use) => Promise<number>;
}

/** Goes on when the reader may, otherwise says how long to wait. */
async function counted(deps: LookupDeps, use: Use): Promise<void> {
  const wait = await deps.count(use);
  if (wait > 0) throw new LookupError('too_many', undefined, wait);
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
  /**
   * Nobody says which book the typed title is, but articles about their author name it: that
   * author's books, for the reader to recognise theirs. Only on the first page.
   */
  maybe: SearchHit[];
  hasMore: boolean;
}

export const PAGE_SIZE = 10;

export async function search(
  deps: LookupDeps,
  query: string,
  lang: string,
  page = 1,
): Promise<SearchPage> {
  await counted(deps, 'search');
  const isbn = toIsbn13(query);
  if (isbn) {
    const found = page === 1 ? await searchIsbn(deps, isbn) : [];
    return { results: await markStored(deps.store, found), maybe: [], hasMore: false };
  }
  const asked = searchOpenLibrary(
    deps.fetch,
    typedQuery(query),
    lang,
    page,
    PAGE_SIZE,
    query,
  ).catch(() => null);
  const [found, answer] = await Promise.all([
    asked,
    page === 1
      ? bookKnownAs(deps, query, lang, asked).catch((error) => {
          console.warn('lookup-book could not look up a title', error);
          return NOTHING;
        })
      : NOTHING,
  ]);
  const { book: known, maybe } = answer;
  if (!found && !known) throw new LookupError('upstream');
  // a book called exactly as typed comes before those that only have the words
  const ours = [...(found?.candidates ?? [])].sort(
    (a, b) => Number(isCalled(b, query)) - Number(isCalled(a, query)),
  );
  const candidates = dedupeCandidates([...(known ? [known] : []), ...ours]);
  // the reader typed a title the hit does not carry: say why it is there
  const knownAs =
    known && !isCalled(known, query)
      ? query.trim().replace(/^./u, (first) => first.toUpperCase())
      : null;
  const other = maybe.filter(({ id }) => !candidates.some((c) => c.id === id));
  const [hits, guesses] = await Promise.all([
    markStored(deps.store, candidates),
    markStored(deps.store, dedupeCandidates(other)),
  ]);
  const first = knownAs ? hits.find((hit) => hit.id === known?.id) : undefined;
  if (first) {
    first.known_as = knownAs;
    // the catalogue may have the book under the typed title only, not linked to the work
    const author = first.authors[0] ?? null;
    const stored = first.story_id
      ? undefined
      : (await deps.store.matchBooks(spellingsOf(query).map((title) => ({ title, author }))))[0];
    if (stored) {
      Object.assign(first, { slug: stored.slug, book_id: stored.id, story_id: stored.story_id });
    }
  }
  return {
    results: hits,
    maybe: guesses,
    hasMore: page < MAX_PAGE && page * PAGE_SIZE < (found?.total ?? 0),
  };
}

async function searchIsbn(deps: LookupDeps, isbn: string): Promise<Candidate[]> {
  const local = await deps.store.findByIsbn([isbn]);
  if (local.length) return [];
  const found = await openLibraryByIsbn(deps.fetch, isbn).catch(() => null);
  return found ? [found] : [];
}

/** What the other sources say about a typed title. */
interface Answer {
  /** The book it belongs to, as Open Library has it. */
  book: Candidate | null;
  /** Books by an author whose articles name the title, when nobody says which one it is. */
  maybe: Candidate[];
}
const NOTHING: Answer = { book: null, maybe: [] };

/**
 * The book a title in another language belongs to. Wikidata is asked for exactly that name; the
 * looser ways only when Open Library found nothing the reader can mean either. Nothing for a
 * title Open Library knows itself.
 */
async function bookKnownAs(
  deps: LookupDeps,
  query: string,
  lang: string,
  asked: Promise<{ candidates: Candidate[] } | null>,
): Promise<Answer> {
  const { store } = deps;
  const key = titleKey(query);
  if (key.length < 3) return NOTHING;
  let known = await remembered(store, query);
  if (known === undefined) {
    known = await namedSo(deps.wikimedia, query);
    if (!known) {
      const found = await asked;
      // it does not answer: the title is looked up again next time
      if (!found) return NOTHING;
      if (!found.candidates.some((c) => isMeant(c, query))) {
        const answer = await looselyKnown(deps, query, lang);
        if (answer && 'id' in answer) {
          const title = answer.original_title ?? answer.title;
          const author = answer.authors[0];
          await remember(store, query, { original_title: title, author, work: answer.work });
          return { book: answer, maybe: [] };
        }
        known = answer;
      }
    }
    await remember(store, query, known);
  }
  if (!known) return NOTHING;
  if (!known.original_title) return { book: null, maybe: await booksBy(deps, known.author, lang) };
  if (titleKey(known.original_title) === key) return NOTHING;
  const book = await inOpenLibrary(deps, known, lang);
  if (!book) return { book, maybe: await booksBy(deps, known.author, lang) };
  // "Ostatnie życzenie": the reader may know it better as "The Last Wish"
  const other = isCalled(book, known.original_title) ? book.original_title : known.original_title;
  return { book: { ...book, original_title: other }, maybe: [] };
}

/**
 * A book found by one spelling of its title is right for all of them. That nobody knows the title,
 * or only its author, holds for the spelling that was typed: with its accents it may be found.
 */
async function remembered(store: BookStore, query: string) {
  const [key, typed] = [titleKey(query), typedKey(query)];
  const known = await store.knownTitle(key);
  return known?.original_title || typed === key ? known : store.knownTitle(typed);
}
const remember = (store: BookStore, query: string, known: KnownTitle | null) =>
  store.rememberTitle(known?.original_title ? titleKey(query) : typedKey(query), known);

/**
 * A title nobody has under exactly that name. Typed without accents it is looked for as it is
 * written; typed with them, only when nothing is found so (one may be missing).
 */
async function looselyKnown(
  deps: LookupDeps,
  query: string,
  lang: string,
): Promise<KnownTitle | Candidate | null> {
  const asTyped = isAccented(query) ? await spelledSo(deps, query, lang) : null;
  if (asTyped) return asTyped;
  let failure: unknown;
  const written = await withAccents(deps.wikimedia, query).catch((error: unknown) => {
    failure = error;
    return null;
  });
  if (written) {
    return (await namedSo(deps.wikimedia, written)) ?? (await spelledSo(deps, written, lang));
  }
  const answer = isAccented(query) ? null : await spelledSo(deps, query, lang);
  // the accents could not be asked for: "nothing" is not to be remembered
  if (!answer && failure) throw failure;
  return answer;
}

/** The book a title in this spelling belongs to, or what is known about it. */
async function spelledSo(
  deps: LookupDeps,
  query: string,
  lang: string,
): Promise<KnownTitle | Candidate | null> {
  const ask = deps.wikimedia;
  // one of them may be busy while the other knows
  const [alike, articles] = await Promise.allSettled([
    namedAlike(ask, query),
    askWikipedia(ask, query),
  ]);
  if (alike.status === 'fulfilled' && alike.value) return alike.value;
  if (articles.status === 'rejected') throw articles.reason;
  const { mentions, about } = articles.value;
  const authors = about.slice(0, MOST_ARTICLES);
  const [mentioned, theirs] = await Promise.all([
    mentionedBook(deps, mentions, query, lang),
    amongWorksBy(ask, authors, query),
  ]);
  if (mentioned ?? theirs) return mentioned ?? theirs;
  if (alike.status === 'rejected') throw alike.reason;
  // one word is named in too many articles to say anything about their authors
  const writer = tellingWords(query).length > 1 ? await writerAmong(ask, authors) : null;
  return writer ? { original_title: null, author: writer, work: null } : null;
}
/** Articles whose subjects may be the author. */
const MOST_ARTICLES = 16;
const tellingWords = (query: string) =>
  titleKey(query)
    .split(' ')
    .filter((word) => word.length > 2);

/** The work a source knows by its title and author, or by its id, in Open Library. */
async function inOpenLibrary(
  deps: LookupDeps,
  { original_title, author, work }: KnownTitle,
  lang: string,
): Promise<Candidate | null> {
  const title = original_title ?? '';
  const named = work ? await workOf(deps, work, lang) : null;
  if (named && agrees(named, title, author)) return named;
  const { candidates } = await searchOpenLibrary(deps.fetch, `${title} ${author}`, lang, 1, 5);
  const byAuthor = candidates.filter((c) =>
    c.authors.some((name) => plain(name) === plain(author)),
  );
  const book =
    byAuthor.find((c) => isCalled(c, title)) ??
    byAuthor[0] ??
    // a name in another script ("Михаил Булгаков"): only a work many publishers printed
    candidates.find(isWidelyPrinted);
  if (!book) return null;
  const readable = book.language === lang || book.language === 'en' || !book.work;
  return readable ? book : ((await workOf(deps, book.work as string, lang)) ?? book);
}

/** Links between the sites are sometimes wrong: the title or the author has to be the same. */
function agrees(book: Candidate, title: string, author: string): boolean {
  const names = plain(author)
    .split(' ')
    .filter((name) => name.length > 2);
  return (
    isCalled(book, title) ||
    book.authors.some((name) => names.some((each) => plain(name).split(' ').includes(each))) ||
    // "村上春樹" cannot be compared
    !book.authors.some((name) => /\p{Script=Latin}/u.test(name))
  );
}

/** A work by its id, shown by an edition in the reader's language, otherwise by an English one. */
async function workOf(deps: LookupDeps, work: string, lang: string): Promise<Candidate | null> {
  const languages = [...new Set([lang, 'en'])];
  const pages = await Promise.all(
    languages.map((each) =>
      searchOpenLibrary(deps.fetch, `key:/works/${work}`, each, 1, 1).catch(() => null),
    ),
  );
  const books = pages.map((page) => page?.candidates[0]);
  return (
    books.find((book, index) => book && book.language === languages[index]) ??
    books.find((book) => !!book) ??
    null
  );
}

/** How many books of an author are offered when the title itself is not known. */
const MAYBE = 9;

async function booksBy(deps: LookupDeps, author: string, lang: string): Promise<Candidate[]> {
  const text = `author:"${author.replace(/["\\]/g, ' ')}"`;
  const { candidates } = await searchOpenLibrary(deps.fetch, text, lang, 1, 20);
  return candidates.sort(mostPrinted).slice(0, MAYBE);
}

const titlesOf = (c: Candidate) => [c.title, c.original_title ?? ''].map(titleKey);
const isCalled = (c: Candidate, title: string) => titlesOf(c).includes(titleKey(title));
/**
 * Whether the reader can mean this hit: it is called so (or begins so, while they type), or it
 * has all the words they typed in its titles and authors. Without the author's name that says too
 * little ("Životinjska farma" is not "Srpska životinjska farma"), except for several words of a
 * work many publishers printed ("potter stone").
 */
const isMeant = (c: Candidate, query: string) => {
  const typed = titleKey(query);
  const bare = (title: string) => title.replace(/^(the|an?) /, '');
  if (titlesOf(c).some((title) => title && bare(title).startsWith(bare(typed)))) return true;
  const words = typed.split(' ');
  const names = c.authors.flatMap((name) => titleKey(name).split(' '));
  const all = [...names, ...titlesOf(c).join(' ').split(' ')];
  const telling =
    words.some((word) => names.includes(word)) || (words.length > 1 && isWidelyPrinted(c));
  return telling && words.every((word) => all.includes(word));
};
const isWidelyPrinted = (c: Candidate) => (c.editions ?? 0) >= 20;
const mostPrinted = (a: Candidate, b: Candidate) => (b.editions ?? 0) - (a.editions ?? 0);

/** Questions to Open Library about one title that Wikipedia mentions. */
const MENTIONS_CHECKED = 3;

/** The book a Wikipedia article means by the typed title, when Open Library has it. */
async function mentionedBook(
  deps: LookupDeps,
  mentions: Mention[],
  query: string,
  lang: string,
): Promise<Candidate | null> {
  const different = new Map(
    mentions.map((mention) => [
      plain(mention.original ?? `${mention.names.join(' ')} ${mention.year}`),
      mention,
    ]),
  );
  const books = await Promise.all(
    [...different.values()]
      .slice(0, MENTIONS_CHECKED)
      .map((mention) => bookOf(deps.fetch, mention, query, lang)),
  );
  return books.find((book) => !!book) ?? null;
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
    // with its apostrophe: "childhood s end" finds nothing
    const text = `title:"${original.replace(/["\\]/g, ' ')}"`;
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
  await counted(deps, 'editions');
  return openLibraryEditions(deps.fetch, work).catch(() => {
    throw new LookupError('upstream');
  });
}

/** What Open Library says about a book, before anything is stored. */
export async function preview(deps: LookupDeps, id: string): Promise<BookPreview> {
  await counted(deps, 'search');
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
  await counted(deps, 'import');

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
  await counted(deps, 'search');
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
  await counted(deps, 'manual');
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
  await counted(deps, 'manual');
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
  'upstream' | 'not_found' | 'conflict' | 'exists' | 'other_book' | 'not_yours' | 'too_many';

export class LookupError extends Error {
  /** The edition in the way (`exists`, `other_book`), as the browser shows it. */
  readonly edition: IsbnAnswer['edition'];

  constructor(
    readonly code: LookupErrorCode,
    book?: StoredEdition,
    /** Seconds until the reader may go on (`too_many`). */
    readonly wait?: number,
  ) {
    super(code);
    this.edition = book ? { id: null, book_id: book.id, ...described(book) } : null;
  }
}
