import { Injectable, inject } from '@angular/core';

import { Supabase } from '../supabase/supabase';

/** The numbers at the top of /stats. */
export interface SiteTotals {
  book_count: number;
  reader_count: number;
  owned_count: number;
  rating_count: number;
  review_count: number;
  /** Copies their owners offer for trade. */
  trade_count: number;
}

/** Catalogue-wide counts (the ranked lists come from Books.ranking). */
@Injectable({ providedIn: 'root' })
export class Stats {
  private readonly supabase = inject(Supabase);

  async totals(): Promise<SiteTotals | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached('stats.totals', async () => {
      const { data } = await this.supabase.db.from('site_totals').select('*').maybeSingle();
      return data
        ? {
            book_count: data.book_count ?? 0,
            reader_count: data.reader_count ?? 0,
            owned_count: data.owned_count ?? 0,
            rating_count: data.rating_count ?? 0,
            review_count: data.review_count ?? 0,
            trade_count: data.trade_count ?? 0,
          }
        : null;
    });
  }
}
