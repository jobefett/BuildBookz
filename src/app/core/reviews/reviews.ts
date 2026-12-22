import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import type { TablesInsert } from '../supabase/database.types';
import { Supabase } from '../supabase/supabase';

/** The signed-in reader's rating of one book, with the review text when they wrote one. */
export interface MyReview {
  rating: number;
  body: string | null;
  /** Set when the review comes from the database (not yet for an unsaved change). */
  created_at?: string;
}

/** `body` left out keeps the current text (rating with the stars only). */
export interface ReviewChange {
  rating: number;
  body?: string | null;
}

/** The edition a review is written from, and the book it is about. */
export interface ReviewedBook {
  id: string;
  story_id: string;
}

const REVIEW_COLUMNS = 'rating, body, created_at';
const UNIQUE_VIOLATION = '23505';

/**
 * The signed-in reader's ratings and reviews: one per book, shared by all its editions, and of
 * any book (no shelf needed).
 * Writes only ever touch their own rows (RLS checks auth.uid() = user_id as well); every
 * method answers null/false for guests.
 */
@Injectable({ providedIn: 'root' })
export class Reviews {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  async mine(storyId: string): Promise<MyReview | null> {
    const user = this.auth.user();
    if (!user || !this.supabase.client) return null;
    return this.supabase.cached(`review.${user.id}.${storyId}`, async () => {
      const { data } = await this.supabase.db
        .from('reviews')
        .select(REVIEW_COLUMNS)
        .eq('user_id', user.id)
        .eq('story_id', storyId)
        .maybeSingle();
      return data;
    });
  }

  /**
   * Rates (and optionally reviews) a book: changes the reader's review when there is one,
   * otherwise writes a new one. Blank text is stored as no text.
   */
  async save(book: ReviewedBook, change: ReviewChange): Promise<MyReview | null> {
    const user = this.auth.user();
    if (!user) return null;
    const values =
      change.body === undefined
        ? { rating: change.rating }
        : { rating: change.rating, body: reviewText(change.body) };

    const updated = await this.update(user.id, book.story_id, values);
    if (updated !== undefined) return updated;

    // a trigger adds the story
    const row = { user_id: user.id, book_id: book.id, ...values };
    const { data, error } = await this.supabase.db
      .from('reviews')
      .insert(row as TablesInsert<'reviews'>)
      .select(REVIEW_COLUMNS)
      .single();
    // another tab wrote the review in between: change that one instead
    if (error?.code === UNIQUE_VIOLATION) {
      return (await this.update(user.id, book.story_id, values)) ?? null;
    }
    return error ? null : data;
  }

  /** Deletes the reader's rating and review of a book. */
  async remove(storyId: string): Promise<boolean> {
    const user = this.auth.user();
    if (!user) return false;
    const { error, count } = await this.supabase.db
      .from('reviews')
      .delete({ count: 'exact' })
      .eq('user_id', user.id)
      .eq('story_id', storyId);
    return !error && count === 1;
  }

  /** The changed review; null when the change failed; undefined when there is no review yet. */
  private async update(
    userId: string,
    storyId: string,
    values: { rating: number; body?: string | null },
  ): Promise<MyReview | null | undefined> {
    const { data, error } = await this.supabase.db
      .from('reviews')
      .update(values)
      .eq('user_id', userId)
      .eq('story_id', storyId)
      .select(REVIEW_COLUMNS)
      .maybeSingle();
    if (error) return null;
    return data ?? undefined;
  }
}

/** Review text as stored: trimmed, and null instead of an empty string. */
export function reviewText(body: string | null | undefined): string | null {
  const text = body?.trim();
  return text ? text : null;
}
