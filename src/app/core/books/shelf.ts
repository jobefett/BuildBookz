import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import type { TablesInsert } from '../supabase/database.types';
import { Supabase } from '../supabase/supabase';
import { type GenreCount, type ListBook, searchTerms } from './books';
import { type Condition, toCondition } from './conditions';
import { type EditionFacts, editionLine } from './edition-name';

export type ShelfStatus = 'owned' | 'wishlist';

/** The signed-in reader's copy of one edition, or their wish for the book (a row of user_books). */
export interface MyEntry {
  status: ShelfStatus;
  available_for_trade: boolean;
  /** Said when the copy is offered, then kept; null when it was never offered. */
  condition: Condition | null;
  /** The reader said that the copy is this edition; false while it is the one the site showed. */
  edition_chosen: boolean;
}

/** One of the signed-in reader's copies of a book, or their wish for it, with its edition. */
export interface MyCopy extends MyEntry {
  edition: EditionFacts & { id: string; slug: string; title: string };
}

/** One line of a shelf ("My library", a profile): the copy, its owner's rating and the book. */
export interface LibraryEntry extends MyEntry {
  created_at: string;
  rating: number | null;
  book: ListBook;
}

/** Which part of a shelf to list: owned, wished-for or offered books. */
export type ShelfGroup = 'owned' | 'wish' | 'trade';
export type ShelfSort = 'added' | 'title' | 'author' | 'rating';

/** The genres of each part of a shelf, the most frequent first. */
export type ShelfGenres = Record<ShelfGroup, GenreCount[]>;

export interface ShelfQuery {
  group?: ShelfGroup;
  sort?: ShelfSort;
  /** Words matched as prefixes of title, author or publisher (accents do not matter). */
  filter?: string;
  genre?: string | null;
  /** Only copies whose edition their owner has not chosen yet. */
  unchosen?: boolean;
}

export type ShelfChange = Partial<Pick<MyEntry, 'available_for_trade' | 'condition'>>;

/** owned: the reader already has the edition the copy should become. */
export type EditionChangeResult = 'changed' | 'owned' | 'failed';

const ENTRY_COLUMNS = 'status, available_for_trade, condition, edition_chosen';
const UNIQUE_VIOLATION = '23505';

/**
 * The signed-in reader's shelf. Writes only ever touch their own rows (RLS checks
 * auth.uid() = user_id as well); every method answers null/false for guests.
 */
@Injectable({ providedIn: 'root' })
export class Shelf {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /**
   * The reader's copies of a book, one per edition, or their wish for it; the first copy first.
   */
  async copies(storyId: string): Promise<MyCopy[]> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return [];
    return this.supabase.cached(`copies.${user.id}.${storyId}`, async () => {
      const { data } = await this.supabase.db
        .from('user_books')
        .select(
          `${ENTRY_COLUMNS}, edition:books!user_books_book_id_fkey!inner(id, slug, title, publisher, published_year)`,
        )
        .eq('user_id', user.id)
        .eq('story_id', storyId)
        .order('created_at');
      return (data ?? []).map((row) => ({ ...toEntry(row), edition: row.edition }));
    });
  }

  /** The reader's entry for one edition, or null when it is not on their shelf. */
  async entry(bookId: string): Promise<MyEntry | null> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return null;
    return this.supabase.cached(`entry.${user.id}.${bookId}`, async () => {
      const { data } = await this.supabase.db
        .from('user_books')
        .select(ENTRY_COLUMNS)
        .eq('user_id', user.id)
        .eq('book_id', bookId)
        .maybeSingle();
      return data ? toEntry(data) : null;
    });
  }

  /**
   * The signed-in reader's shelf status of each of these books (missing = not on the shelf),
   * whichever edition they have.
   */
  async statusAmong(bookIds: string[]): Promise<Map<string, ShelfStatus>> {
    const user = this.auth.user();
    if (!user || !this.supabase.client || !bookIds.length) return new Map();
    const { data } = await this.supabase.db.rpc('shelf_statuses', { books: bookIds });
    return new Map((data ?? []).map((row) => [row.book_id, row.status as ShelfStatus]));
  }

  /**
   * Puts an edition on the shelf, or the book on the wishlist, and answers what the book is to
   * the reader then: one they already have in any edition is never moved back to the wishlist.
   * A copy on the shelf ends the wish for the book (a database rule). `chosen`: the reader said
   * that this is their edition.
   */
  async put(bookId: string, status: ShelfStatus, chosen = false): Promise<ShelfStatus | null> {
    const user = this.auth.user();
    if (!user) return null;
    // a trigger adds the story
    const row = { user_id: user.id, book_id: bookId, status, edition_chosen: chosen };
    const { error } = await this.supabase.db
      .from('user_books')
      .insert(row as TablesInsert<'user_books'>);
    if (!error) return status;
    if (error.code !== UNIQUE_VIOLATION) return null;
    if (status === 'wishlist') return (await this.statusAmong([bookId])).get(bookId) ?? null;
    // the wish was for this very edition, or the copy is already there
    const { error: failed } = await this.supabase.db
      .from('user_books')
      .update({ status, ...(chosen ? { edition_chosen: true } : {}) })
      .eq('user_id', user.id)
      .eq('book_id', bookId);
    return failed ? null : status;
  }

  /**
   * The reader's copy is another edition than the shelf says: it moves with its condition,
   * offer, review and open trades. The same edition again only confirms it.
   */
  async changeEdition(from: string, to: string): Promise<EditionChangeResult> {
    if (!this.auth.user()) return 'failed';
    const { error } = await this.supabase.db.rpc('change_edition', {
      from_book: from,
      to_book: to,
    });
    if (!error) return 'changed';
    return error.code === UNIQUE_VIOLATION ? 'owned' : 'failed';
  }

  /** A copy is offered only together with its condition (a database rule). */
  async update(bookId: string, change: ShelfChange): Promise<MyEntry | null> {
    const user = this.auth.user();
    if (!user) return null;
    const { data, error } = await this.supabase.db
      .from('user_books')
      .update(change)
      .eq('user_id', user.id)
      .eq('book_id', bookId)
      .select(ENTRY_COLUMNS)
      .single();
    return error ? null : toEntry(data);
  }

  async remove(bookId: string): Promise<boolean> {
    const user = this.auth.user();
    if (!user) return false;
    const { error, count } = await this.supabase.db
      .from('user_books')
      .delete({ count: 'exact' })
      .eq('user_id', user.id)
      .eq('book_id', bookId);
    return !error && count === 1;
  }

  /**
   * One page of any reader's shelf (shelves are public) with their own ratings: newest
   * first, by title, by the author's last name, or best rated first (unrated last).
   */
  async entries(userId: string, query: ShelfQuery, page: PageRequest): Promise<Page<LibraryEntry>> {
    if (!this.supabase.client) return { rows: [], hasMore: false, total: 0 };
    const group = query.group ?? 'owned';
    const genre = query.genre ?? null;
    const sort = query.sort ?? 'added';
    const terms = searchTerms(query.filter ?? '');
    const only = query.unchosen ? 'unchosen' : 'every';
    const key = `shelf.${userId}.${group}.${sort}.${genre ?? 'all'}.${terms}.${only}.${page.offset}`;
    return this.supabase.cached(key, async () => {
      // only the note about editions says how many there are; the tabs have counts of their own
      const counted = query.unchosen ? ({ count: 'exact' } as const) : undefined;
      let request = this.supabase.db.from('shelf_entries').select(SHELF_COLUMNS, counted);
      request = request.eq('user_id', userId);
      if (group === 'owned') request = request.eq('status', 'owned');
      if (group === 'wish') request = request.eq('status', 'wishlist');
      if (group === 'trade') request = request.eq('available_for_trade', true);
      if (query.unchosen) request = request.eq('edition_chosen', false);
      if (genre) request = request.contains('genres', [genre]);
      if (terms) request = request.textSearch('search_vector', terms, { config: 'simple' });
      if (sort === 'title') request = request.order('title', { ascending: true });
      if (sort === 'author') {
        request = request
          .order('author_key', { ascending: true })
          .order('title', { ascending: true });
      }
      if (sort === 'rating') {
        request = request.order('rating', { ascending: false, nullsFirst: false });
      }
      const { data, count } = await request
        .order('created_at', { ascending: false })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).flatMap(toLibraryEntry), page.limit, count);
    });
  }

  /** How many books of each genre a reader has in every part of the shelf. */
  async genres(userId: string): Promise<ShelfGenres> {
    if (!this.supabase.client) return { owned: [], wish: [], trade: [] };
    return this.supabase.cached(`shelf.genres.${userId}`, async () => {
      const { data } = await this.supabase.db
        .from('shelf_genre_counts')
        .select('genre, owned_count, wish_count, trade_count')
        .eq('user_id', userId);
      const part = (count: (row: NonNullable<typeof data>[number]) => number | null) =>
        (data ?? [])
          .flatMap((row) => {
            const books = count(row);
            return row.genre && books ? [{ genre: row.genre, book_count: books }] : [];
          })
          .sort((a, b) => b.book_count - a.book_count || a.genre.localeCompare(b.genre));
      return {
        owned: part((row) => row.owned_count),
        wish: part((row) => row.wish_count),
        trade: part((row) => row.trade_count),
      };
    });
  }
}

const SHELF_COLUMNS =
  'book_id, status, available_for_trade, condition, edition_chosen, created_at, rating, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres, publisher, published_year, edition_count';

function toLibraryEntry(row: {
  book_id: string | null;
  status: string | null;
  available_for_trade: boolean | null;
  condition: string | null;
  edition_chosen: boolean | null;
  created_at: string | null;
  rating: number | null;
  slug: string | null;
  title: string | null;
  authors: string[] | null;
  cover_url: string | null;
  cover_c1: string | null;
  cover_c2: string | null;
  drawn: unknown;
  pages: number | null;
  genres: string[] | null;
  publisher: string | null;
  published_year: number | null;
  edition_count: number | null;
}): LibraryEntry[] {
  if (!row.book_id || !row.slug || !row.title) return [];
  return [
    {
      ...toEntry({
        status: row.status ?? 'owned',
        available_for_trade: !!row.available_for_trade,
        condition: row.condition,
        edition_chosen: !!row.edition_chosen,
      }),
      created_at: row.created_at ?? '',
      rating: row.rating,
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
        edition: (row.edition_count ?? 0) > 1 ? editionLine(row) : null,
      },
    },
  ];
}

function toEntry(row: {
  status: string;
  available_for_trade: boolean;
  condition: string | null;
  edition_chosen: boolean;
}): MyEntry {
  return {
    status: row.status === 'wishlist' ? 'wishlist' : 'owned',
    available_for_trade: row.available_for_trade,
    condition: toCondition(row.condition),
    edition_chosen: row.edition_chosen,
  };
}
