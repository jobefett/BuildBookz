import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { Supabase } from '../supabase/supabase';
import { searchTerms } from './books';

export type ShelfStatus = 'owned' | 'wishlist';

/** The signed-in reader's copy of one book (a row of user_books). */
export interface MyEntry {
  status: ShelfStatus;
  read: boolean;
  available_for_trade: boolean;
}

export interface LibraryBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
}

/** One line of a shelf ("My library", a profile): the copy, its owner's rating and the book. */
export interface LibraryEntry extends MyEntry {
  created_at: string;
  rating: number | null;
  book: LibraryBook;
}

/** Which part of a shelf to list. */
export type ShelfGroup = 'all' | 'read' | 'wish' | 'trade';
export type ShelfSort = 'added' | 'title' | 'rating';

export interface ShelfQuery {
  group?: ShelfGroup;
  sort?: ShelfSort;
  /** Words matched as prefixes of title, author or publisher (accents do not matter). */
  filter?: string;
}

export type ShelfChange = Partial<MyEntry>;

const ENTRY_COLUMNS = 'status, read, available_for_trade';

/**
 * The signed-in reader's shelf. Writes only ever touch their own rows (RLS checks
 * auth.uid() = user_id as well); every method answers null/false for guests.
 */
@Injectable({ providedIn: 'root' })
export class Shelf {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** The reader's entry for a book, or null when it is not on their shelf. */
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

  /** Which of these books the signed-in reader owns (empty for guests). */
  async ownedAmong(bookIds: string[]): Promise<Set<string>> {
    const user = this.auth.user();
    if (!user || !this.supabase.client || !bookIds.length) return new Set();
    const { data } = await this.supabase.db
      .from('user_books')
      .select('book_id')
      .eq('user_id', user.id)
      .eq('status', 'owned')
      .in('book_id', bookIds);
    return new Set((data ?? []).map((row) => row.book_id));
  }

  /** The signed-in reader's shelf status of each of these books (missing = not on the shelf). */
  async statusAmong(bookIds: string[]): Promise<Map<string, ShelfStatus>> {
    const user = this.auth.user();
    if (!user || !this.supabase.client || !bookIds.length) return new Map();
    const { data } = await this.supabase.db
      .from('user_books')
      .select('book_id, status')
      .eq('user_id', user.id)
      .in('book_id', bookIds);
    return new Map((data ?? []).map((row) => [row.book_id, row.status as ShelfStatus]));
  }

  async add(bookId: string, status: ShelfStatus): Promise<MyEntry | null> {
    const user = this.auth.user();
    if (!user) return null;
    const { data, error } = await this.supabase.db
      .from('user_books')
      .insert({ user_id: user.id, book_id: bookId, status })
      .select(ENTRY_COLUMNS)
      .single();
    return error ? null : toEntry(data);
  }

  /** Moving a book to the wishlist also takes it off the trade list (a database rule). */
  async update(bookId: string, change: ShelfChange): Promise<MyEntry | null> {
    const user = this.auth.user();
    if (!user) return null;
    const values =
      change.status === 'wishlist' ? { ...change, available_for_trade: false } : change;
    const { data, error } = await this.supabase.db
      .from('user_books')
      .update(values)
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
   * first, by title, or best rated first (unrated last).
   */
  async entries(userId: string, query: ShelfQuery, page: PageRequest): Promise<Page<LibraryEntry>> {
    if (!this.supabase.client) return { rows: [], hasMore: false, total: 0 };
    const group = query.group ?? 'all';
    const sort = query.sort ?? 'added';
    const terms = searchTerms(query.filter ?? '');
    const key = `shelf.${userId}.${group}.${sort}.${terms}.${page.offset}`;
    return this.supabase.cached(key, async () => {
      let request = this.supabase.db.from('shelf_entries').select(SHELF_COLUMNS);
      request = request.eq('user_id', userId);
      if (group === 'read') request = request.eq('read', true);
      if (group === 'wish') request = request.eq('status', 'wishlist');
      if (group === 'trade') request = request.eq('available_for_trade', true);
      if (terms) request = request.textSearch('search_vector', terms, { config: 'simple' });
      if (sort === 'title') request = request.order('title', { ascending: true });
      if (sort === 'rating') {
        request = request.order('rating', { ascending: false, nullsFirst: false });
      }
      const { data } = await request
        .order('created_at', { ascending: false })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).flatMap(toLibraryEntry), page.limit);
    });
  }
}

const SHELF_COLUMNS =
  'book_id, status, read, available_for_trade, created_at, rating, slug, title, authors, cover_url';

function toLibraryEntry(row: {
  book_id: string | null;
  status: string | null;
  read: boolean | null;
  available_for_trade: boolean | null;
  created_at: string | null;
  rating: number | null;
  slug: string | null;
  title: string | null;
  authors: string[] | null;
  cover_url: string | null;
}): LibraryEntry[] {
  if (!row.book_id || !row.slug || !row.title) return [];
  return [
    {
      ...toEntry({
        status: row.status ?? 'owned',
        read: !!row.read,
        available_for_trade: !!row.available_for_trade,
      }),
      created_at: row.created_at ?? '',
      rating: row.rating,
      book: {
        id: row.book_id,
        slug: row.slug,
        title: row.title,
        authors: row.authors ?? [],
        cover_url: row.cover_url,
      },
    },
  ];
}

function toEntry(row: { status: string; read: boolean; available_for_trade: boolean }): MyEntry {
  return {
    status: row.status === 'wishlist' ? 'wishlist' : 'owned',
    read: row.read,
    available_for_trade: row.available_for_trade,
  };
}
