import { Injectable, inject } from '@angular/core';

import { type Page, type PageRequest, rangeOf, toPage } from '../../core/data/paged';
import { Supabase } from '../../core/supabase/supabase';

export interface ShelfBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
}

export interface ProfileReview {
  rating: number;
  body: string;
  created_at: string;
  book: ShelfBook;
}

const BOOK_COLUMNS = 'id, slug, title, authors, cover_url';

/** A reader's written reviews, for their public profile (the shelf comes from Shelf). */
@Injectable({ providedIn: 'root' })
export class ProfileData {
  private readonly supabase = inject(Supabase);

  reviews(userId: string, page: PageRequest): Promise<Page<ProfileReview>> {
    return this.supabase.cached(`profile.reviews.${userId}.${page.offset}`, async () => {
      const { data } = await this.supabase.db
        .from('reviews')
        .select(`rating, body, created_at, book:books!inner(${BOOK_COLUMNS})`)
        .eq('user_id', userId)
        .not('body', 'is', null)
        .order('created_at', { ascending: false })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage(
        (data ?? []).map((r) => ({
          rating: r.rating,
          body: r.body ?? '',
          created_at: r.created_at,
          book: r.book,
        })),
        page.limit,
      );
    });
  }
}
