import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import type { BookCard, ListBook } from '../books/books';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { plainText, spelledWords } from '../search/words';
import { Supabase } from '../supabase/supabase';

/** A reader in a list (readers page, search results). */
export interface ReaderCard {
  id: string;
  username: string;
  display_name: string;
  city: string | null;
  avatar_url: string | null;
  book_count: number;
}

/** A reader's counts (profile header, library tabs). */
export interface ReaderCounts {
  book_count: number;
  owned_count: number;
  wishlist_count: number;
  trade_count: number;
  review_count: number;
}

/** A book on a similar reader's shelf; `shared`: the signed-in reader has it too. */
export type SharedBook = PreviewBook & { shared: boolean };

/**
 * A reader on "Similar taste": how many books both keep, how well they match (0–100) and their
 * shelf, the shared books first.
 */
export interface SimilarReader {
  id: string;
  username: string;
  display_name: string;
  city: string | null;
  avatar_url: string | null;
  shared_count: number;
  match: number;
  books: SharedBook[];
}

/** A book on "Books for you": liked by readers of similar taste, not on the reader's shelf. */
export type RecommendedBook = BookCard & {
  score: number;
  recommender_count: number;
};

/** A review the reader wrote, with the book it is about. */
export interface BookReviewed {
  rating: number;
  body: string;
  created_at: string;
  book: ListBook;
}

/** A book on a shelf in miniature. */
export type PreviewBook = Pick<
  ListBook,
  'id' | 'slug' | 'title' | 'authors' | 'cover_url' | 'cover_c1' | 'cover_c2' | 'drawn' | 'pages'
>;

/** A reader in a list, with the newest books of their shelf. */
export type ReaderOnShelf = ReaderCard & { books: PreviewBook[] };

/** A reader with the newest books of their shelf (the guest home page). */
export interface ReaderShelf {
  reader: Omit<ReaderCard, 'book_count'>;
  owned_count: number;
  books: PreviewBook[];
}

export interface ReaderFilter {
  /** Words that must all appear in the name, username or city (accents do not matter). */
  query?: string;
  /** Only readers from this city (case and accents do not matter). */
  city?: string | null;
  /** Leave the signed-in reader out (the readers page; search results keep them). */
  excludeMe?: boolean;
}

const CARD_COLUMNS = 'id, username, display_name, city, avatar_url, book_count';
const COUNT_COLUMNS = 'book_count, owned_count, wishlist_count, trade_count, review_count';
/** Books on a shelf in miniature: on a similar reader's or a friend's card, and on others. */
const SHARED_SHELF = 40;
const SHELF = 30;
const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };

/** Readers who chose a username: lists, search, counts and "Similar taste". */
@Injectable({ providedIn: 'root' })
export class Readers {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** Readers with the most books first; a query of only punctuation finds nobody. */
  async list(filter: ReaderFilter, page: PageRequest): Promise<Page<ReaderCard>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    const words = spelledWords(filter.query ?? '');
    if (filter.query?.trim() && !words.length) return EMPTY_PAGE;
    const city = filter.city?.trim() ? plainText(filter.city.trim()) : null;
    const me = filter.excludeMe ? (this.auth.user()?.id ?? null) : null;
    const key = `readers.${words.join('+')}.${city ?? ''}.${me ?? ''}.${page.offset}`;
    return this.supabase.cached(key, async () => {
      let query = this.supabase.db.from('reader_cards').select(CARD_COLUMNS, { count: 'exact' });
      for (const [word, ...others] of words) {
        query = others.length
          ? query.or([word, ...others].map((each) => `search_text.ilike.%${each}%`).join(','))
          : query.ilike('search_text', `%${word}%`);
      }
      if (city) query = query.eq('city_key', city);
      if (me) query = query.neq('id', me);
      const { data, count } = await query
        .order('book_count', { ascending: false })
        .order('username', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).flatMap(toCard), page.limit, count);
    });
  }

  /** The same list, every reader with their shelf in miniature. */
  async listShelves(filter: ReaderFilter, page: PageRequest): Promise<Page<ReaderOnShelf>> {
    const { rows, ...rest } = await this.list(filter, page);
    const ids = rows.map(({ id }) => id);
    const books = await this.supabase.cached(`shelves.${ids.join()}`, () =>
      this.previews(ids, SHELF),
    );
    return { rows: rows.map((row) => ({ ...row, books: booksOf(books, row.id) })), ...rest };
  }

  /** The readers with the most books on the shelf, each with the newest of them. */
  async shelves(readers: number, booksEach: number): Promise<ReaderShelf[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached('readers.shelves', async () => {
      const { data } = await this.supabase.db
        .from('reader_cards')
        .select('id, username, display_name, city, avatar_url, book_count, owned_count')
        .gt('owned_count', 0)
        .order('owned_count', { ascending: false })
        .order('username', { ascending: true })
        .limit(readers);
      const rows = (data ?? []).flatMap((row) =>
        toCard(row).map(({ id, username, display_name, city, avatar_url }) => ({
          reader: { id, username, display_name, city, avatar_url },
          owned_count: row.owned_count ?? 0,
        })),
      );
      const books = await this.previews(
        rows.map(({ reader }) => reader.id),
        booksEach,
      );
      return rows.map((row) => ({ ...row, books: booksOf(books, row.reader.id) }));
    });
  }

  /** The newest books these readers own. */
  private async previews(readers: string[], size: number): Promise<BookOnShelf<PreviewBook>[]> {
    if (!readers.length || !this.supabase.client) return [];
    const { data } = await this.supabase.db.rpc('shelf_previews', { readers, size });
    return data ?? [];
  }

  /**
   * The shelves of readers the signed-in reader compares with (similar readers, friends): the
   * books both have first.
   */
  async sharedShelves(readers: string[]): Promise<ReadonlyMap<string, SharedBook[]>> {
    const books = await this.supabase.cached(`shelves.shared.${readers.join()}`, () =>
      this.compared(readers),
    );
    return new Map(readers.map((id) => [id, booksOf(books, id)]));
  }

  private async compared(readers: string[]): Promise<BookOnShelf<SharedBook>[]> {
    if (!readers.length || !this.auth.user() || !this.supabase.client) return [];
    const { data } = await this.supabase.db.rpc('similar_shelves', { readers, size: SHARED_SHELF });
    return data ?? [];
  }

  /** Shelf and review counts of one reader; null when they have no username yet. */
  async counts(readerId: string): Promise<ReaderCounts | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached(`reader.counts.${readerId}`, async () => {
      const { data } = await this.supabase.db
        .from('reader_cards')
        .select(COUNT_COLUMNS)
        .eq('id', readerId)
        .maybeSingle();
      return data
        ? {
            book_count: data.book_count ?? 0,
            owned_count: data.owned_count ?? 0,
            wishlist_count: data.wishlist_count ?? 0,
            trade_count: data.trade_count ?? 0,
            review_count: data.review_count ?? 0,
          }
        : null;
    });
  }

  /** The signed-in reader's best matches (empty for guests). */
  async similar(page: PageRequest): Promise<Page<SimilarReader>> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`similar.${user.id}.${page.offset}`, async () => {
      const { data } = await this.supabase.db
        .rpc('similar_readers')
        .order('match', { ascending: false })
        .order('shared_count', { ascending: false })
        .order('username', { ascending: true })
        .range(...rangeOf(page));
      const { rows, ...rest } = toPage(data, page.limit);
      const books = await this.compared(rows.map(({ id }) => id));
      return { rows: rows.map((row) => ({ ...row, books: booksOf(books, row.id) })), ...rest };
    });
  }

  /** Books the signed-in reader's similar readers rated 4 or 5, best first (empty for guests). */
  async recommended(page: PageRequest): Promise<Page<RecommendedBook>> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`recommended.${user.id}.${page.offset}`, async () => {
      const { data } = await this.supabase.db
        .rpc('recommended_books')
        .order('score', { ascending: false })
        .order('recommender_count', { ascending: false })
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(data, page.limit);
    });
  }

  /** The reviews a reader wrote, newest first (ratings without text are not reviews). */
  async reviews(readerId: string, page: PageRequest): Promise<Page<BookReviewed>> {
    if (!this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`reviews.by.${readerId}.${page.offset}`, async () => {
      const { data } = await this.supabase.db
        .from('reviews')
        .select(
          'rating, body, created_at, book:books!reviews_book_id_fkey!inner(id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres)',
        )
        .eq('user_id', readerId)
        .not('body', 'is', null)
        .order('created_at', { ascending: false })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(
        (data ?? []).map((row) => ({ ...row, body: row.body ?? '' })),
        page.limit,
      );
    });
  }
}

type BookOnShelf<T> = T & { reader_id: string };

function booksOf<T>(books: readonly BookOnShelf<T>[], readerId: string): BookOnShelf<T>[] {
  return books.filter((book) => book.reader_id === readerId);
}

function toCard(row: {
  id: string | null;
  username: string | null;
  display_name: string | null;
  city: string | null;
  avatar_url: string | null;
  book_count: number | null;
}): ReaderCard[] {
  if (!row.id || !row.username) return [];
  return [
    {
      id: row.id,
      username: row.username,
      display_name: row.display_name ?? '',
      city: row.city,
      avatar_url: row.avatar_url,
      book_count: row.book_count ?? 0,
    },
  ];
}
