import { Injectable, inject } from '@angular/core';

import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { searchWords } from '../search/words';
import type { Tables } from '../supabase/database.types';
import { Supabase } from '../supabase/supabase';
import { type Condition, toCondition } from './conditions';
import { toIsbn13 } from './isbn';

export type Book = Tables<'books'>;

export interface BookStats {
  owner_count: number;
  wishlist_count: number;
  for_trade_count: number;
  review_count: number;
  avg_rating: number | null;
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
  pages: number | null;
  genres: string[];
}

/** What the catalogue knows about a book's readers. */
export interface BookFacts {
  owner_count: number;
  avg_rating: number | null;
}

export type BookCard = ListBook & BookFacts;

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

/** A hit from Open Library / Google Books; `slug` is set when the catalogue already has it. */
export interface LookupHit {
  source: 'openlibrary' | 'googlebooks';
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  publisher: string | null;
  isbn13: string | null;
  cover_url: string | null;
  /** The catalogue book this hit already is (another edition counts), or null. */
  slug: string | null;
  book_id: string | null;
}

/** Hits per lookup-book page (PAGE_SIZE in supabase/functions/lookup-book/lookup.ts). */
export const LOOKUP_PAGE_SIZE = 10;

export interface LookupPage {
  results: LookupHit[];
  hasMore: boolean;
}

export type LookupErrorCode = 'unavailable' | 'not_found' | 'failed';
export type LookupResult<T> = { ok: true; value: T } | { ok: false; code: LookupErrorCode };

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
const CARD_COLUMNS =
  'id, slug, title, authors, cover_url, cover_c1, cover_c2, pages, genres, owner_count, avg_rating';
const LISTED_COLUMNS =
  'book_id, slug, title, authors, cover_url, cover_c1, cover_c2, pages, genres, updated_at, readers';
const EMPTY_STATS: BookStats = {
  owner_count: 0,
  wishlist_count: 0,
  for_trade_count: 0,
  review_count: 0,
  avg_rating: null,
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
      const { data: book } = await db.from('books').select('*').eq('slug', slug).maybeSingle();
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
            }
          : EMPTY_STATS,
      };
    });
  }

  /** Readers who own the book (with a username), first owners first. */
  async owners(bookId: string, page: PageRequest): Promise<Page<BookOwner>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`owners.${bookId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('user_books')
        .select(`available_for_trade, condition, reader:profiles!inner(${READER_COLUMNS})`, {
          count: 'exact',
        })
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

  /** Readers who wish for the book (with a username), first wishes first. */
  async wishers(bookId: string, page: PageRequest): Promise<Page<BookWisher>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`wishers.${bookId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('user_books')
        .select(`reader:profiles!inner(${READER_COLUMNS})`, { count: 'exact' })
        .eq('book_id', bookId)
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
      return toPage((data ?? []).flatMap(toListed), page.limit);
    });
  }

  /** The newest books offered for trade, for the wall of covers (`viewer` as above). */
  async offeredCovers(viewer: string | null, limit: number): Promise<ListBook[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached(`listed.covers.${viewer ?? 'guest'}`, async () => {
      const { data } = await this.supabase.db
        .from('trade_board')
        .select(LISTED_COLUMNS)
        .eq('kind', 'offers')
        .order('updated_at', { ascending: false })
        .order('book_id', { ascending: true })
        .limit(limit);
      return (data ?? []).flatMap(toListed).map(({ book }) => book);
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

  /** Written reviews of a book, newest first (ratings without text only count in the stats). */
  async writtenReviews(bookId: string, page: PageRequest): Promise<Page<BookReview>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`reviews.${bookId}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .from('reviews')
        .select(`rating, body, created_at, reader:profiles!inner(${READER_COLUMNS})`, {
          count: 'exact',
        })
        .eq('book_id', bookId)
        .not('body', 'is', null)
        .order('created_at', { ascending: false })
        .order('user_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(data, page.limit, count);
    });
  }

  /** Catalogue page: most owned first unless sorted otherwise, optionally one genre. */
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
      if (sort === 'owners') query = query.order('owner_count', { ascending: false });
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
   * most wished for. Books nobody keeps or rated are left out.
   */
  async ranking(kind: Ranking, page: PageRequest): Promise<Page<RankedBook>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`ranking.${kind}.${page.offset}`, async () => {
      let query = this.supabase.db
        .from('book_cards')
        .select(`${CARD_COLUMNS}, wishlist_count, review_count`);
      if (kind === 'owned') {
        query = query.gt('owner_count', 0).order('owner_count', { ascending: false });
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
   * the most owned first.
   */
  async searchCatalogue(query: string, page: PageRequest): Promise<Page<BookCard>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    const isbn = toIsbn13(query);
    const terms = isbn ? '' : searchTerms(query);
    if (!isbn && !terms) return EMPTY_PAGE;
    return this.supabase.cached(`search.books.${isbn ?? terms}.${page.offset}`, async () => {
      let request = this.supabase.db.from('book_cards').select(CARD_COLUMNS, { count: 'exact' });
      request = isbn
        ? request.eq('isbn13', isbn)
        : request.textSearch('search_vector', terms, { config: 'simple' });
      const { data, count } = await request
        .order('owner_count', { ascending: false })
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).map(toCard), page.limit, count);
    });
  }

  /**
   * Open Library / Google Books through the lookup-book function (signed-in readers).
   * `page` starts at 1.
   */
  async lookup(query: string, lang: string, page = 1): Promise<LookupResult<LookupPage>> {
    const result = await this.invoke<LookupPage>({ action: 'search', query, lang, page });
    return result.ok
      ? { ok: true, value: { results: result.value.results, hasMore: !!result.value.hasMore } }
      : result;
  }

  /** Stores the hit in the catalogue (or finds it there) and returns the catalogue book. */
  async import(
    hit: Pick<LookupHit, 'source' | 'id'>,
  ): Promise<LookupResult<{ id: string; slug: string }>> {
    const result = await this.invoke<{ book: { id: string; slug: string } }>({
      action: 'import',
      source: hit.source,
      id: hit.id,
    });
    return result.ok ? { ok: true, value: result.value.book } : result;
  }

  private async invoke<T>(body: Record<string, string | number>): Promise<LookupResult<T>> {
    const client = this.supabase.client;
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.functions.invoke<T>('lookup-book', { body });
    if (!error && data) return { ok: true, value: data };
    const status = (error as { context?: Response } | null)?.context?.status;
    return {
      ok: false,
      code: status === 404 ? 'not_found' : status === 502 ? 'unavailable' : 'failed',
    };
  }
}

function toListed(row: {
  book_id: string | null;
  slug: string | null;
  title: string | null;
  authors: string[] | null;
  cover_url: string | null;
  cover_c1: string | null;
  cover_c2: string | null;
  pages: number | null;
  genres: string[] | null;
  updated_at: string | null;
  readers: unknown;
}): ListedBook[] {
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
        pages: row.pages,
        genres: row.genres ?? [],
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

function toCard(
  row: ListBook & { owner_count: number | null; avg_rating: number | null },
): BookCard {
  return { ...row, owner_count: row.owner_count ?? 0 };
}

/**
 * "Na drini ćup" → "na:* & drini:* & cup:*" for to_tsquery: accents removed like the
 * search vector (immutable_unaccent), only letters and digits, at most six words.
 */
export function searchTerms(query: string): string {
  return searchWords(query)
    .map((word) => `${word}:*`)
    .join(' & ');
}
