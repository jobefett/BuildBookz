import { Injectable, inject } from '@angular/core';

import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { spelledWords } from '../search/words';
import type { Tables } from '../supabase/database.types';
import { Supabase } from '../supabase/supabase';
import { type Condition, toCondition } from './conditions';
import { type EditionFacts, editionLine } from './edition-name';
import { toIsbn13 } from './isbn';
import { type LookupResult, callLookup } from './lookup-function';

/** A book on its own page. */
export type Book = Pick<
  Tables<'books'>,
  | 'id'
  | 'slug'
  | 'title'
  | 'work_title'
  | 'authors'
  | 'cover_url'
  | 'cover_c1'
  | 'cover_c2'
  | 'drawn'
  | 'pages'
  | 'genres'
  | 'publisher'
  | 'published_year'
  | 'first_year'
  | 'language'
  | 'isbn13'
  | 'series'
  | 'external_source'
  | 'story_id'
>;

/** Owners and offers of one edition; wishes and ratings of the book, whichever the edition. */
export interface BookStats {
  owner_count: number;
  wishlist_count: number;
  for_trade_count: number;
  review_count: number;
  avg_rating: number | null;
  /** Owners and offers of any edition. */
  story_owner_count: number;
  story_for_trade_count: number;
}

/** A book in a list: what its cover, spine and line need. */
export interface ListBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  /** The cover's main and accent colour, or null when they are not known. */
  cover_c1: string | null;
  cover_c2: string | null;
  /** What the cover is drawn from when there is no picture (books.drawn). */
  drawn?: unknown;
  pages: number | null;
  genres: string[];
  /** "Berkley, 1978", where the title alone does not say which edition this is. */
  edition?: string | null;
}

/** A book on the wall of covers behind a page's header. */
export type WallBook = Pick<
  ListBook,
  'id' | 'title' | 'authors' | 'cover_url' | 'cover_c1' | 'cover_c2' | 'drawn'
>;

/** What the catalogue knows about a book's readers. */
export interface BookFacts {
  owner_count: number;
  avg_rating: number | null;
}

export type BookCard = ListBook &
  BookFacts & {
    /** Of a book's editions, the one that stands for it where the book is shown once. */
    lead?: boolean | null;
  };

/** A book found in the catalogue, with what a search says about it. */
export type FoundBook = BookCard &
  EditionFacts & {
    story_id: string;
    first_year: number | null;
    /** How many editions of the book readers have. */
    edition_count: number;
  };

/** The order of the catalogue: most owned (the default), best rated, newest, by title. */
export const CATALOGUE_SORTS = ['owners', 'rating', 'new', 'title'] as const;
export type CatalogueSort = (typeof CATALOGUE_SORTS)[number];

export interface BookReader {
  id: string;
  username: string | null;
  display_name: string;
  city: string | null;
  avatar_url: string | null;
}

export interface BookOwner {
  reader: BookReader;
  available_for_trade: boolean;
  /** What the copy is like, when its owner said so. */
  condition: Condition | null;
  /** The owner said that the copy is this edition. */
  edition_chosen: boolean;
}

/** An owner of another edition of the book. */
export interface OtherOwner extends BookOwner {
  edition: Omit<ListBook, 'edition' | 'genres'> & EditionFacts & { language: string | null };
}

/** A reader who has the book on their wishlist. */
export interface BookWisher {
  reader: BookReader;
}

/** Which global trade list: books offered for trade, or books readers wish for. */
export type TradeListing = 'offers' | 'wanted';

/** A reader on a global trade list, and what their copy is like (offers only). */
export type ListedReader = BookReader & { condition: Condition | null };

/** One line of a global trade list: a book and every reader who offers or wants it. */
export interface ListedBook {
  updated_at: string;
  book: ListBook;
  /** Newest change first. */
  readers: ListedReader[];
}

/** The number of books in a global trade list, and of every genre in it. */
export interface ListingCounts {
  total: number;
  genres: GenreCount[];
}

export interface BookReview {
  rating: number;
  body: string | null;
  created_at: string;
  reader: BookReader;
}

export interface BookPageData {
  book: Book;
  stats: BookStats;
}

/** The ranked lists of the statistics page. */
export type Ranking = 'owned' | 'rated' | 'wanted';

/** A book needs this many ratings before it is ranked by its average. */
export const MIN_RATINGS_TO_RANK = 2;

/** A book Open Library knows, shown by the edition that fits the reader best. */
export interface LookupHit {
  /** The record of that edition, or of the work when no edition fits. */
  id: string;
  /** The Open Library work, whose editions the reader can choose from. */
  work: string | null;
  title: string;
  authors: string[];
  year: number | null;
  publisher: string | null;
  isbn13: string | null;
  language: string | null;
  cover_url: string | null;
  first_year: number | null;
  /** The title Open Library gives the work, when the shown edition has another one. */
  original_title: string | null;
  /** How many editions the work has, or null when that is not known. */
  editions: number | null;
  /** Found by its ISBN: exactly the edition the reader has in mind. */
  exact: boolean;
  /** The edition of the book that is in the catalogue, or null. */
  slug: string | null;
  book_id: string | null;
  story_id: string | null;
  /**
   * The title the reader typed, in whatever language, when the hit does not carry it: another
   * source knew whose it is.
   */
  known_as: string | null;
  /**
   * Only a guess: nobody says which book the typed title is, but articles about this author name
   * it, so the reader may recognise theirs among the author's books.
   */
  maybe?: boolean;
}

/** What Open Library says about a book nobody has here yet. */
export interface BookPreview {
  cover_url: string | null;
  genres: string[];
  /** In whatever language Open Library has it. */
  description: string | null;
}

/** Hits per lookup-book page (PAGE_SIZE in supabase/functions/lookup-book/lookup.ts). */
export const LOOKUP_PAGE_SIZE = 10;

export interface LookupPage {
  results: LookupHit[];
  hasMore: boolean;
}

export interface GenreCount {
  genre: string;
  book_count: number;
}

/** A genre on the statistics page: its books as they stand on its shelf, the most owned first. */
export interface GenreShelf extends GenreCount {
  books: Omit<ListBook, 'genres'>[];
}

/** A ranked book on the statistics page. */
export interface RankedBook extends BookCard {
  wishlist_count: number;
  review_count: number;
}

const READER_COLUMNS = 'id, username, display_name, city, avatar_url';
const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };
const BOOK_COLUMNS =
  'id, slug, title, work_title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres, publisher, published_year, first_year, language, isbn13, series, external_source, story_id';
const BASIC_COLUMNS =
  'id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres, avg_rating';
/** Every edition as an entry of its own. */
const CARD_COLUMNS =
  `${BASIC_COLUMNS}, owner_count, edition_count, publisher, published_year, lead` as const;
/** A book once, whatever its editions (with `lead`): owners of any of them. */
const STORY_COLUMNS = `${BASIC_COLUMNS}, owner_count:story_owner_count` as const;
const LISTED_COLUMNS =
  'book_id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres, updated_at, readers, publisher, published_year';
const WALL_COLUMNS = 'story_id, title, authors, cover_url, cover_c1, cover_c2, drawn';
/** Books a wall needs before the same cover comes round too soon. */
const FULL_WALL = 12;
const EMPTY_STATS: BookStats = {
  owner_count: 0,
  wishlist_count: 0,
  for_trade_count: 0,
  review_count: 0,
  avg_rating: null,
  story_owner_count: 0,
  story_for_trade_count: 0,
};

/** The shared catalogue: reading is public; new books arrive through lookup-book. */
@Injectable({ providedIn: 'root' })
export class Books {
  private readonly supabase = inject(Supabase);

  /** A book with its counts; null when the slug is unknown. */
  async page(slug: string): Promise<BookPageData | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached(`book.${slug}`, async () => {
      const db = this.supabase.db;
      const { data: book } = await db
        .from('books')
        .select(BOOK_COLUMNS)
        .eq('slug', slug)
        .maybeSingle();
      if (!book) return null;
      const stats = await db.from('book_stats').select('*').eq('book_id', book.id).maybeSingle();
      return {
        book,
        stats: stats.data
          ? {
              owner_count: stats.data.owner_count ?? 0,
              wishlist_count: stats.data.wishlist_count ?? 0,
              for_trade_count: stats.data.for_trade_count ?? 0,
              review_count: stats.data.review_count ?? 0,
              avg_rating: stats.data.avg_rating,
              story_owner_count: stats.data.story_owner_count ?? 0,
              story_for_trade_count: stats.data.story_for_trade_count ?? 0,
            }
          : EMPTY_STATS,
      };
    });
  }

  /** Readers who own this edition (with a username), first owners first. */
  async owners(bookId: string, page: PageRequest): Promise<Page<BookOwner>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`owners.${bookId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('user_books')
        .select(
          `available_for_trade, condition, edition_chosen, reader:profiles!inner(${READER_COLUMNS})`,
          { count: 'exact' },
        )
        .eq('book_id', bookId)
        .eq('status', 'owned')
        .not('reader.username', 'is', null)
        .order('created_at', { ascending: true })
        .order('user_id', { ascending: true })
        .range(...rangeOf(page));
      const owners = (data ?? []).map((row) => ({ ...row, condition: toCondition(row.condition) }));
      return toPage(owners, page.limit, count);
    });
  }

  /** Readers who own another edition of the book, and which one; the most recent copies last. */
  async otherOwners(storyId: string, bookId: string, page: PageRequest): Promise<Page<OtherOwner>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`owners.other.${bookId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('user_books')
        .select(
          `available_for_trade, condition, edition_chosen, reader:profiles!inner(${READER_COLUMNS}), edition:books!user_books_book_id_fkey!inner(id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, publisher, published_year, language)`,
          { count: 'exact' },
        )
        .eq('story_id', storyId)
        .neq('book_id', bookId)
        .eq('status', 'owned')
        .not('reader.username', 'is', null)
        .order('created_at', { ascending: true })
        .order('user_id', { ascending: true })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      const owners = (data ?? []).map((row) => ({ ...row, condition: toCondition(row.condition) }));
      return toPage(owners, page.limit, count);
    });
  }

  /** Readers who wish for the book, in any edition (with a username), first wishes first. */
  async wishers(storyId: string, page: PageRequest): Promise<Page<BookWisher>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`wishers.${storyId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('user_books')
        .select(`reader:profiles!inner(${READER_COLUMNS})`, { count: 'exact' })
        .eq('story_id', storyId)
        .eq('status', 'wishlist')
        .not('reader.username', 'is', null)
        .order('created_at', { ascending: true })
        .order('user_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(data, page.limit, count);
    });
  }

  /**
   * Every book offered for trade, or every wished-for book, each once with all its readers;
   * the newest change first (view trade_board, which leaves out the signed-in reader's own
   * books). `viewer` is the signed-in reader's id, for the cache only.
   */
  async listed(
    kind: TradeListing,
    genre: string | null,
    viewer: string | null,
    page: PageRequest,
  ): Promise<Page<ListedBook>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    const key = `listed.${kind}.${genre ?? 'all'}.${viewer ?? 'guest'}.${page.offset}`;
    return this.supabase.cached(key, async () => {
      let query = this.supabase.db.from('trade_board').select(LISTED_COLUMNS).eq('kind', kind);
      if (genre) query = query.contains('genres', [genre]);
      const { data } = await query
        .order('updated_at', { ascending: false })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(
        // an offer is a copy of this edition; a wish is for any
        (data ?? []).flatMap((row) => toListed(row, kind === 'offers')),
        page.limit,
      );
    });
  }

  /**
   * The wall of covers of the trade pages (`viewer` as above): the newest books offered for
   * trade, then those readers want. With only a few of them the most owned books of the
   * catalogue fill it up, so that the wall never shows one book over and over.
   */
  async tradeCovers(viewer: string | null, limit: number): Promise<WallBook[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached(`listed.covers.${viewer ?? 'guest'}`, async () => {
      const db = this.supabase.db;
      const listed = (kind: TradeListing) =>
        db
          .from('trade_board')
          .select(`id:book_id, ${WALL_COLUMNS}`)
          .eq('kind', kind)
          .order('updated_at', { ascending: false })
          .order('book_id', { ascending: true })
          .limit(limit);
      const [offers, wanted] = await Promise.all([listed('offers'), listed('wanted')]);
      const books = new Map<string, WallBook>();
      const add = (rows: (WallBook & { story_id: string })[] | null) => {
        for (const row of rows ?? []) if (!books.has(row.story_id)) books.set(row.story_id, row);
      };
      add(offers.data);
      add(wanted.data);
      if (books.size < FULL_WALL) {
        const { data } = await db
          .from('book_cards')
          .select(`id, ${WALL_COLUMNS}`)
          .eq('listed', true)
          .eq('lead', true)
          .order('story_owner_count', { ascending: false })
          .order('id', { ascending: true })
          .limit(FULL_WALL + books.size);
        for (const book of data ?? []) if (books.size < FULL_WALL) add([book]);
      }
      return [...books.values()].slice(0, limit);
    });
  }

  /** How many books both global trade lists have, in all and per genre (`viewer` as above). */
  async listedCounts(viewer: string | null): Promise<Record<TradeListing, ListingCounts>> {
    const counts: Record<TradeListing, ListingCounts> = {
      offers: { total: 0, genres: [] },
      wanted: { total: 0, genres: [] },
    };
    if (!this.supabase.client) return counts;
    return this.supabase.cached(`listed.counts.${viewer ?? 'guest'}`, async () => {
      const { data } = await this.supabase.db
        .from('trade_board_counts')
        .select('kind, genre, book_count')
        .order('book_count', { ascending: false })
        .order('genre', { ascending: true });
      for (const { kind, genre, book_count } of data ?? []) {
        const list = counts[kind === 'wanted' ? 'wanted' : 'offers'];
        if (genre) list.genres.push({ genre, book_count: book_count ?? 0 });
        else list.total = book_count ?? 0;
      }
      return counts;
    });
  }

  /**
   * Written reviews of a book, whichever edition their writers have, newest first (ratings
   * without text only count in the stats).
   */
  async writtenReviews(storyId: string, page: PageRequest): Promise<Page<BookReview>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`reviews.${storyId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('reviews')
        .select(`rating, body, created_at, reader:profiles!inner(${READER_COLUMNS})`, {
          count: 'exact',
        })
        .eq('story_id', storyId)
        .not('body', 'is', null)
        .order('created_at', { ascending: false })
        .order('user_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(data, page.limit, count);
    });
  }

  /**
   * Catalogue page: most owned first unless sorted otherwise, optionally one genre. Every
   * edition somebody has is an entry; the editions of a much owned book come together.
   */
  async catalogue(
    genre: string | null,
    page: PageRequest,
    sort: CatalogueSort = 'owners',
  ): Promise<Page<BookCard>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    const key = `catalogue.${genre ?? 'all'}.${sort}.${page.offset}.${page.limit}`;
    return this.supabase.cached(key, async () => {
      // only books someone owns, wants or rated; a book stored by "Add a book" and then
      // never shelved stays reachable by search and its own page
      let query = this.supabase.db.from('book_cards').select(CARD_COLUMNS).eq('listed', true);
      if (genre) query = query.contains('genres', [genre]);
      if (sort === 'owners') {
        query = query
          .order('story_owner_count', { ascending: false })
          .order('owner_count', { ascending: false });
      }
      if (sort === 'new') query = query.order('created_at', { ascending: false });
      if (sort === 'rating') {
        query = query
          .order('avg_rating', { ascending: false, nullsFirst: false })
          .order('review_count', { ascending: false });
      }
      const { data } = await query
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).map(toCard), page.limit);
    });
  }

  /**
   * The statistics lists: most owned, best rated (at least MIN_RATINGS_TO_RANK ratings) and
   * most wished for, each book once with all its editions. Books nobody keeps or rated are left
   * out.
   */
  async ranking(kind: Ranking, page: PageRequest): Promise<Page<RankedBook>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`ranking.${kind}.${page.offset}`, async () => {
      let query = this.supabase.db
        .from('book_cards')
        .select(`${STORY_COLUMNS}, wishlist_count, review_count`)
        .eq('lead', true);
      if (kind === 'owned') {
        query = query.gt('story_owner_count', 0).order('story_owner_count', { ascending: false });
      } else if (kind === 'wanted') {
        query = query.gt('wishlist_count', 0).order('wishlist_count', { ascending: false });
      } else {
        query = query
          .gte('review_count', MIN_RATINGS_TO_RANK)
          .order('avg_rating', { ascending: false })
          .order('review_count', { ascending: false });
      }
      const { data } = await query
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(
        (data ?? []).map((row) => ({
          ...toCard(row),
          wishlist_count: row.wishlist_count ?? 0,
          review_count: row.review_count ?? 0,
        })),
        page.limit,
      );
    });
  }

  /** Genres that have books, the largest first. */
  async genres(): Promise<GenreCount[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached('genres', async () => {
      const { data } = await this.supabase.db
        .from('genre_counts')
        .select('genre, book_count')
        .order('book_count', { ascending: false })
        .order('genre', { ascending: true });
      return (data ?? []).flatMap((g) =>
        g.genre ? [{ genre: g.genre, book_count: g.book_count ?? 0 }] : [],
      );
    });
  }

  /**
   * Every genre with its number of books and the books to draw on its shelf: all of them, or
   * in proportion when the largest genre has more than `size`.
   */
  async genreShelves(size: number): Promise<GenreShelf[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached('genres.shelves', async () => {
      const { data } = await this.supabase.db.rpc('genre_shelves', { size });
      const shelves = new Map<string, GenreShelf>();
      for (const { genre, book_count, ...book } of data ?? []) {
        const shelf = shelves.get(genre) ?? { genre, book_count, books: [] };
        shelf.books.push(book);
        shelves.set(genre, shelf);
      }
      return [...shelves.values()];
    });
  }

  /** Books like this one: by the same author first, then those sharing its rarer genres. */
  async similar(bookId: string, limit: number): Promise<BookCard[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached(`books.like.${bookId}`, async () => {
      const { data } = await this.supabase.db.rpc('similar_books', { book: bookId }).limit(limit);
      return (data ?? []).map(toCard);
    });
  }

  /**
   * Our own catalogue: an exact ISBN, or every word as a prefix of title/author/publisher;
   * the most owned first. An edition is named when readers have several, or have others.
   */
  async searchCatalogue(query: string, page: PageRequest): Promise<Page<FoundBook>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    const isbn = toIsbn13(query);
    const terms = isbn ? '' : searchTerms(query);
    if (!isbn && !terms) return EMPTY_PAGE;
    return this.supabase.cached(`search.books.${isbn ?? terms}.${page.offset}`, async () => {
      let request = this.supabase.db
        .from('book_cards')
        .select(`${CARD_COLUMNS}, story_id, first_year`, { count: 'exact' });
      request = isbn
        ? request.eq('isbn13', isbn)
        : request.textSearch('search_vector', terms, { config: 'simple' });
      const { data, count } = await request
        .order('story_owner_count', { ascending: false })
        .order('owner_count', { ascending: false })
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      const found = (data ?? []).map((row) => ({
        ...toCard(row),
        publisher: row.publisher,
        published_year: row.published_year,
        story_id: row.story_id,
        first_year: row.first_year,
        edition_count: row.edition_count ?? 0,
        ...(row.owner_count ? {} : { edition: editionLine(row) }),
      }));
      return toPage(found, page.limit, count);
    });
  }

  /** Open Library through the lookup-book function (signed-in readers); `page` starts at 1. */
  async lookup(query: string, lang: string, page = 1): Promise<LookupResult<LookupPage>> {
    const body = { action: 'search', query, lang, page };
    const result = await callLookup<LookupPage & { maybe?: LookupHit[] }>(
      this.supabase.client,
      body,
    );
    if (!result.ok) return result;
    const { results, maybe = [], hasMore } = result.value;
    const guesses = maybe.map((hit) => ({ ...hit, maybe: true }));
    return { ok: true, value: { results: [...results, ...guesses], hasMore: !!hasMore } };
  }

  /** More about an Open Library record; nothing is stored. */
  async preview(id: string): Promise<LookupResult<BookPreview>> {
    const result = await callLookup<{ book: BookPreview }>(this.supabase.client, {
      action: 'preview',
      id,
    });
    return result.ok ? { ok: true, value: result.value.book } : result;
  }

  /** Stores an Open Library record (or finds it) in the catalogue and returns its entry. */
  async import(id: string): Promise<LookupResult<{ id: string; slug: string }>> {
    const result = await callLookup<{ book: { id: string; slug: string } }>(this.supabase.client, {
      action: 'import',
      id,
    });
    return result.ok ? { ok: true, value: result.value.book } : result;
  }
}

function toListed(
  row: {
    book_id: string | null;
    slug: string | null;
    title: string | null;
    authors: string[] | null;
    cover_url: string | null;
    cover_c1: string | null;
    cover_c2: string | null;
    drawn: unknown;
    pages: number | null;
    genres: string[] | null;
    updated_at: string | null;
    readers: unknown;
    publisher: string | null;
    published_year: number | null;
  },
  named: boolean,
): ListedBook[] {
  if (!row.book_id || !row.slug || !row.title) return [];
  return [
    {
      updated_at: row.updated_at ?? '',
      book: {
        id: row.book_id,
        slug: row.slug,
        title: row.title,
        authors: row.authors ?? [],
        cover_url: row.cover_url,
        cover_c1: row.cover_c1,
        cover_c2: row.cover_c2,
        drawn: row.drawn,
        pages: row.pages,
        genres: row.genres ?? [],
        edition: named ? editionLine(row) : null,
      },
      readers: Array.isArray(row.readers)
        ? (row.readers as ListedReader[]).map((reader) => ({
            ...reader,
            condition: toCondition(reader.condition),
          }))
        : [],
    },
  ];
}

interface CardRow {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  cover_c1: string | null;
  cover_c2: string | null;
  drawn: unknown;
  pages: number | null;
  genres: string[];
  avg_rating: number | null;
  owner_count: number | null;
  edition_count?: number | null;
  publisher?: string | null;
  published_year?: number | null;
}

/** An entry of the catalogue; it names its edition when readers have several of the book. */
function toCard(row: CardRow): BookCard {
  const { id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres } = row;
  const several = (row.edition_count ?? 0) > 1;
  return {
    ...{ id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres },
    owner_count: row.owner_count ?? 0,
    avg_rating: row.avg_rating,
    edition: several
      ? editionLine({
          publisher: row.publisher ?? null,
          published_year: row.published_year ?? null,
        })
      : null,
  };
}

/**
 * "Na drini ćup" → "na:* & drini:* & cup:*" for to_tsquery: accents removed like the
 * search vector (immutable_unaccent), only letters and digits, at most six words. A word with
 * several spellings may be any of them: "djavo" → "(djavo:* | davo:*)".
 */
export function searchTerms(query: string): string {
  return spelledWords(query)
    .map((word) => word.map((each) => `${each}:*`).join(' | '))
    .map((any) => (any.includes('|') ? `(${any})` : any))
    .join(' & ');
}
