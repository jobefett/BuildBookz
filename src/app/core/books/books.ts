import { Injectable, inject } from '@angular/core';

import type { Tables } from '../supabase/database.types';
import { Supabase } from '../supabase/supabase';
import { toIsbn13 } from './isbn';

export type Book = Tables<'books'>;

export interface BookStats {
  owner_count: number;
  wishlist_count: number;
  for_trade_count: number;
  review_count: number;
  avg_rating: number | null;
}

/** A cover in a list (catalogue grid, search results). */
export interface BookCard {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  genres: string[];
  owner_count: number;
  avg_rating: number | null;
}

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
  owners: BookOwner[];
  reviews: BookReview[];
}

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
  slug: string | null;
}

export type LookupErrorCode = 'unavailable' | 'not_found' | 'failed';
export type LookupResult<T> = { ok: true; value: T } | { ok: false; code: LookupErrorCode };

export interface GenreCount {
  genre: string;
  book_count: number;
}

const READER_COLUMNS = 'id, username, display_name, city, avatar_url';
const CARD_COLUMNS = 'id, slug, title, authors, cover_url, genres, owner_count, avg_rating';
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

  /**
   * A book with its counts, owners and written reviews (ratings without text only count in
   * the stats); null when the slug is unknown.
   */
  async page(slug: string): Promise<BookPageData | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached(`book.${slug}`, async () => {
      const db = this.supabase.db;
      const { data: book } = await db.from('books').select('*').eq('slug', slug).maybeSingle();
      if (!book) return null;
      const [stats, owners, reviews] = await Promise.all([
        db.from('book_stats').select('*').eq('book_id', book.id).maybeSingle(),
        db
          .from('user_books')
          .select(`available_for_trade, reader:profiles!inner(${READER_COLUMNS})`)
          .eq('book_id', book.id)
          .eq('status', 'owned')
          .not('reader.username', 'is', null)
          .order('created_at', { ascending: true }),
        db
          .from('reviews')
          .select(`rating, body, created_at, reader:profiles!inner(${READER_COLUMNS})`)
          .eq('book_id', book.id)
          .not('body', 'is', null)
          .order('created_at', { ascending: false }),
      ]);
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
        owners: owners.data ?? [],
        reviews: reviews.data ?? [],
      };
    });
  }

  /** Catalogue page: most owned first, optionally one genre. */
  async catalogue(genre: string | null, limit: number): Promise<BookCard[]> {
    if (!this.supabase.client) return [];
    return this.supabase.cached(`catalogue.${genre ?? 'all'}.${limit}`, async () => {
      let query = this.supabase.db.from('book_cards').select(CARD_COLUMNS);
      if (genre) query = query.contains('genres', [genre]);
      const { data } = await query
        .order('owner_count', { ascending: false })
        .order('title', { ascending: true })
        .order('id', { ascending: true })
        .limit(limit);
      return (data ?? []).map(toCard);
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

  /** Our own catalogue: an exact ISBN, or every word as a prefix of title/author/publisher. */
  async searchCatalogue(query: string, limit = 8): Promise<BookCard[]> {
    if (!this.supabase.client) return [];
    const isbn = toIsbn13(query);
    let request = this.supabase.db.from('books').select('id');
    if (isbn) {
      request = request.eq('isbn13', isbn);
    } else {
      const terms = searchTerms(query);
      if (!terms) return [];
      request = request.textSearch('search_vector', terms, { config: 'simple' });
    }
    const { data: ids } = await request.limit(limit);
    if (!ids?.length) return [];
    const { data } = await this.supabase.db
      .from('book_cards')
      .select(CARD_COLUMNS)
      .in(
        'id',
        ids.map((row) => row.id),
      )
      .order('owner_count', { ascending: false });
    return (data ?? []).map(toCard);
  }

  /** Open Library / Google Books through the lookup-book function (signed-in readers). */
  async lookup(query: string, lang: string): Promise<LookupResult<LookupHit[]>> {
    const result = await this.invoke<{ results: LookupHit[] }>({ action: 'search', query, lang });
    return result.ok ? { ok: true, value: result.value.results } : result;
  }

  /** Stores the chosen hit in the catalogue (or finds it there) and returns its slug. */
  async import(hit: Pick<LookupHit, 'source' | 'id'>): Promise<LookupResult<string>> {
    const result = await this.invoke<{ book: { slug: string } }>({
      action: 'import',
      source: hit.source,
      id: hit.id,
    });
    return result.ok ? { ok: true, value: result.value.book.slug } : result;
  }

  private async invoke<T>(body: Record<string, string>): Promise<LookupResult<T>> {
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

function toCard(row: {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  genres: string[];
  owner_count: number | null;
  avg_rating: number | null;
}): BookCard {
  return { ...row, owner_count: row.owner_count ?? 0 };
}

/**
 * "Na drini ćup" → "na:* & drini:* & cup:*" for to_tsquery: accents removed like the
 * search vector (immutable_unaccent), only letters and digits, at most six words.
 */
export function searchTerms(query: string): string {
  return query
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 6)
    .map((word) => `${word}:*`)
    .join(' & ');
}
