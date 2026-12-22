import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import type { ListBook } from '../books/books';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { Supabase } from '../supabase/supabase';

/** added: on their shelf; wants: on their wishlist; rated; reviewed: a rating with a text. */
export const NEWS_KINDS = ['added', 'wants', 'rated', 'reviewed'] as const;
export type NewsKind = (typeof NEWS_KINDS)[number];

/** One line of "Kod prijatelja": what a friend did with a book, and with how many more that day. */
export interface News {
  kind: NewsKind;
  at: string;
  /** Further books the same friend added, wished for or rated that day. */
  more: number;
  rating: number | null;
  reader: {
    id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
  };
  book: {
    id: string;
    slug: string;
    title: string;
    authors: string[];
    cover_url: string | null;
    cover_c1: string | null;
    cover_c2: string | null;
    drawn?: unknown;
  };
}

/** Only what the wall of covers draws. */
export type WallCover = Pick<
  ListBook,
  'id' | 'title' | 'authors' | 'cover_url' | 'cover_c1' | 'cover_c2' | 'drawn'
>;

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };

/**
 * What the signed-in reader's friends did, worked out from their shelves, ratings and reviews
 * (friends_feed() and friends_books()). Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Feed {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** The newest news first. */
  async news(page: PageRequest): Promise<Page<News>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`feed.${me}.${page.offset}`, async () => {
      const { data } = await this.supabase.db
        .rpc('friends_feed')
        .order('at', { ascending: false })
        .order('reader_id', { ascending: true })
        .order('kind', { ascending: true })
        .order('book_id', { ascending: true })
        .range(...rangeOf(page));
      return toPage((data ?? []).flatMap(toNews), page.limit);
    });
  }

  /** Books friends own, the newest on a shelf first (the wall behind the greeting). */
  async friendsBooks(limit: number): Promise<WallCover[]> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return [];
    return this.supabase.cached(`feed.books.${me}`, async () => {
      // no list of columns: a function's answer cannot be sorted by a column that is left out
      const { data } = await this.supabase.db
        .rpc('friends_books')
        .order('added_at', { ascending: false })
        .order('id', { ascending: true })
        .limit(limit);
      return data ?? [];
    });
  }
}

function toNews(row: {
  kind: string;
  at: string;
  more: number;
  rating: number | null;
  reader_id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  book_id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  cover_c1: string | null;
  cover_c2: string | null;
  drawn: unknown;
}): News[] {
  const kind = NEWS_KINDS.find((known) => known === row.kind);
  if (!kind) return [];
  return [
    {
      kind,
      at: row.at,
      more: row.more,
      rating: row.rating,
      reader: {
        id: row.reader_id,
        username: row.username,
        display_name: row.display_name,
        avatar_url: row.avatar_url,
      },
      book: {
        id: row.book_id,
        slug: row.slug,
        title: row.title,
        authors: row.authors,
        cover_url: row.cover_url,
        cover_c1: row.cover_c1,
        cover_c2: row.cover_c2,
        drawn: row.drawn,
      },
    },
  ];
}
