import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';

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

/** One line of "My library". */
export interface LibraryEntry extends MyEntry {
  created_at: string;
  rating: number | null;
  book: LibraryBook;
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

  /** Everything on the reader's shelf, newest first, with their own rating. */
  async library(): Promise<LibraryEntry[]> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return [];
    return this.supabase.cached(`library.${user.id}`, async () => {
      const db = this.supabase.db;
      const [shelf, ratings] = await Promise.all([
        db
          .from('user_books')
          .select(
            `${ENTRY_COLUMNS}, created_at, book:books!inner(id, slug, title, authors, cover_url)`,
          )
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
        db.from('reviews').select('book_id, rating').eq('user_id', user.id),
      ]);
      const byBook = new Map((ratings.data ?? []).map((r) => [r.book_id, r.rating]));
      return (shelf.data ?? []).map((row) => ({
        ...toEntry(row),
        created_at: row.created_at,
        rating: byBook.get(row.book.id) ?? null,
        book: row.book,
      }));
    });
  }
}

function toEntry(row: { status: string; read: boolean; available_for_trade: boolean }): MyEntry {
  return {
    status: row.status === 'wishlist' ? 'wishlist' : 'owned',
    read: row.read,
    available_for_trade: row.available_for_trade,
  };
}
