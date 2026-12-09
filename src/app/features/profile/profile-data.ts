import { Injectable, inject } from '@angular/core';

import { Supabase } from '../../core/supabase/supabase';

export interface ShelfBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
}

export interface ShelfEntry {
  status: 'owned' | 'wishlist';
  read: boolean;
  available_for_trade: boolean;
  rating: number | null;
  book: ShelfBook;
}

export interface ProfileReview {
  rating: number;
  body: string;
  created_at: string;
  book: ShelfBook;
}

export interface ProfileShelf {
  entries: ShelfEntry[];
  reviews: ProfileReview[];
}

const BOOK_COLUMNS = 'id, slug, title, authors, cover_url';

/** A reader's shelf and written reviews, for their public profile. */
@Injectable({ providedIn: 'root' })
export class ProfileData {
  private readonly supabase = inject(Supabase);

  shelf(userId: string): Promise<ProfileShelf> {
    return this.supabase.cached(`shelf.${userId}`, async () => {
      const db = this.supabase.db;
      const [shelf, reviews] = await Promise.all([
        db
          .from('user_books')
          .select(`status, read, available_for_trade, book:books!inner(${BOOK_COLUMNS})`)
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
        db
          .from('reviews')
          .select(`book_id, rating, body, created_at, book:books!inner(${BOOK_COLUMNS})`)
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
      ]);
      const ratings = new Map((reviews.data ?? []).map((r) => [r.book_id, r.rating]));
      return {
        entries: (shelf.data ?? []).map((row) => ({
          status: row.status === 'wishlist' ? 'wishlist' : 'owned',
          read: row.read,
          available_for_trade: row.available_for_trade,
          rating: ratings.get(row.book.id) ?? null,
          book: row.book,
        })),
        reviews: (reviews.data ?? [])
          .filter((r) => r.body?.trim())
          .map((r) => ({
            rating: r.rating,
            body: r.body ?? '',
            created_at: r.created_at,
            book: r.book,
          })),
      };
    });
  }
}
