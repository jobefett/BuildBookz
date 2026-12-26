import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import type { ListBook } from './books';
import type { EditionFacts } from './edition-name';
import { type LookupResult, type NamedEdition, callLookup } from './lookup-function';

/** An edition stored in the catalogue. */
export interface SiteEdition extends ListBook, EditionFacts {
  isbn13: string | null;
  language: string | null;
  /** The Open Library record it came from; null for one a reader entered. */
  external_id: string | null;
  /** Entered by hand by a reader. */
  by_reader: boolean;
  owner_count: number;
}

/** What all editions of a book share, and those that are in the catalogue. */
export interface Story {
  id: string;
  title: string;
  authors: string[];
  genres: string[];
  first_year: number | null;
  /** The Open Library work, when any edition came from there. */
  work: string | null;
  /** The most owned first. */
  editions: SiteEdition[];
}

/** An edition Open Library lists. */
export interface PrintedEdition {
  id: string;
  title: string;
  language: string | null;
  publisher: string | null;
  year: number | null;
  pages: number | null;
  isbn13: string | null;
  cover_url: string | null;
}

/** What a reader writes about an edition no source has. */
export interface EditionDescription {
  title: string;
  publisher: string | null;
  year: number | null;
  language: string | null;
  pages: number | null;
  isbn: string | null;
  /**
   * The edition whose cover it shows, visibly cut; null for none. Left out of a correction it
   * stays as it was.
   */
  cover_of?: EditionRef | null;
}

/** An edition stored in the catalogue, or an Open Library record. */
export type EditionRef = { book: string } | { id: string };

export interface StoredBook {
  id: string;
  slug: string;
}

/** Whose an ISBN is: nobody's we know, an edition of the described book, or another book's. */
export interface IsbnAnswer {
  match: 'none' | 'same' | 'other';
  edition: NamedEdition | null;
}

const EDITION_COLUMNS =
  'id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, genres, publisher, published_year, language, isbn13, external_id, external_source, work_id, story_id, first_year';

/**
 * The editions of one book: those in the catalogue (public), those Open Library knows, and new
 * ones, chosen there or described by a reader (through lookup-book, signed-in readers only).
 */
@Injectable({ providedIn: 'root' })
export class Editions {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** The book this edition belongs to with its editions; null for an unknown id. */
  async storyOf(bookId: string): Promise<Story | null> {
    if (!this.supabase.client) return null;
    const { data } = await this.supabase.db
      .from('books')
      .select('story_id')
      .eq('id', bookId)
      .maybeSingle();
    return data ? this.story(data.story_id) : null;
  }

  /** The signed-in reader entered this edition by hand and nobody else has it: they may correct it. */
  async mayCorrect(bookId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return false;
    return this.supabase.cached(`mayCorrect.${me}.${bookId}`, async () => {
      const { data } = await this.supabase.db.rpc('can_correct_edition', { book: bookId });
      return data === true;
    });
  }

  async story(storyId: string): Promise<Story | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached(`story.${storyId}`, async () => {
      const db = this.supabase.db;
      const [books, cards] = await Promise.all([
        db.from('books').select(EDITION_COLUMNS).eq('story_id', storyId).order('created_at'),
        db.from('book_cards').select('id, owner_count').eq('story_id', storyId),
      ]);
      const rows = books.data ?? [];
      const first = rows.find((row) => row.id === storyId) ?? rows[0];
      if (!first) return null;
      const owners = new Map((cards.data ?? []).map((card) => [card.id, card.owner_count ?? 0]));
      return {
        id: storyId,
        title: first.title,
        authors: first.authors,
        genres: first.genres,
        first_year: first.first_year,
        work: rows.find((row) => row.work_id)?.work_id ?? null,
        editions: rows
          .map((row) => ({
            ...row,
            by_reader: row.external_source === 'manual',
            owner_count: owners.get(row.id) ?? 0,
          }))
          .sort((a, b) => b.owner_count - a.owner_count),
      };
    });
  }

  /** Every printed edition Open Library lists for a work. */
  async printed(work: string): Promise<LookupResult<PrintedEdition[]>> {
    const result = await this.call<{ editions: PrintedEdition[] }>({ action: 'editions', work });
    return result.ok ? { ok: true, value: result.value.editions } : result;
  }

  async whoseIsbn(
    isbn: string,
    of: { book: string | null; work: string | null },
  ): Promise<LookupResult<IsbnAnswer>> {
    return this.call<IsbnAnswer>({ action: 'isbn', isbn, ...of });
  }

  /** Stores an edition described by the reader, of a book that is stored or only found. */
  async describe(base: EditionRef, edition: EditionDescription): Promise<LookupResult<StoredBook>> {
    return this.saved({ action: 'add_edition', base, ...edition });
  }

  /** Corrects an edition the reader described, while nobody else has it. */
  async correct(book: string, edition: EditionDescription): Promise<LookupResult<StoredBook>> {
    return this.saved({ action: 'edit_edition', book, ...edition });
  }

  private async saved(body: Record<string, unknown>): Promise<LookupResult<StoredBook>> {
    const result = await this.call<{ book: StoredBook }>(body);
    return result.ok ? { ok: true, value: result.value.book } : result;
  }

  private call<T>(body: Record<string, unknown>): Promise<LookupResult<T>> {
    return callLookup<T>(this.supabase.client, body);
  }
}
