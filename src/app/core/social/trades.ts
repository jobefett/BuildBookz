import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { Supabase } from '../supabase/supabase';

export type TradeStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';
export type TradeDirection = 'received' | 'sent';

export interface TradeBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
}

/** A trade request as one side sees it: the books, the other reader and, once accepted, their contact. */
export interface TradeCard {
  id: string;
  status: TradeStatus;
  direction: TradeDirection;
  note: string | null;
  created_at: string;
  book: TradeBook;
  offered: TradeBook | null;
  other: {
    id: string;
    username: string;
    display_name: string;
    city: string | null;
    avatar_url: string | null;
  };
  contact: string | null;
}

export interface TradeRequestInput {
  ownerId: string;
  bookId: string;
  offeredBookId?: string | null;
  note?: string | null;
}

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };

const CARD_COLUMNS = [
  'id, status, direction, note, created_at',
  'book_id, book_slug, book_title, book_authors, book_cover_url',
  'offered_book_id, offered_slug, offered_title, offered_authors, offered_cover_url',
  'other_id, other_username, other_display_name, other_city, other_avatar_url, other_contact',
].join(', ');

/**
 * Trade requests (table trade_requests, view trade_cards) and the reader's own trade contact
 * (table trade_contacts). Only the two readers of a request see it; the contact of the other
 * side appears once a request between them was accepted. Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Trades {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** Asks an owner for a book they offer for trade; true when it was stored. */
  async request(input: TradeRequestInput): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === input.ownerId) return false;
    const { error } = await this.supabase.db.from('trade_requests').insert({
      requester_id: me,
      owner_id: input.ownerId,
      book_id: input.bookId,
      offered_book_id: input.offeredBookId || null,
      note: input.note?.trim() || null,
    });
    return !error;
  }

  /** The owner accepts or declines a pending request. */
  respond(id: string, answer: 'accepted' | 'declined'): Promise<boolean> {
    return this.setStatus(id, answer, 'owner_id');
  }

  /** The requester takes back a pending request. */
  cancel(id: string): Promise<boolean> {
    return this.setStatus(id, 'cancelled', 'requester_id');
  }

  /** One page of received or sent requests, newest first. */
  async list(direction: TradeDirection, page: PageRequest): Promise<Page<TradeCard>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`trades.${me}.${direction}.${page.offset}`, async () => {
      const { data, error } = await this.supabase.db
        .from('trade_cards')
        .select(CARD_COLUMNS)
        .eq('direction', direction)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      if (error) throw error;
      return toPage(((data ?? []) as unknown as CardRow[]).map(toCard), page.limit);
    });
  }

  /** Owners of this book whom the signed-in reader already asked (pending requests). */
  async pendingOwners(bookId: string): Promise<Set<string>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return new Set();
    const ids = await this.supabase.cached(`trades.pending.${me}.${bookId}`, async () => {
      const { data } = await this.supabase.db
        .from('trade_requests')
        .select('owner_id')
        .eq('requester_id', me)
        .eq('book_id', bookId)
        .eq('status', 'pending');
      return (data ?? []).map((row) => row.owner_id);
    });
    return new Set(ids);
  }

  /** The signed-in reader's own books offered for trade (to offer in return), by title. */
  async myTradeBooks(): Promise<TradeBook[]> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return [];
    const { data } = await this.supabase.db
      .from('shelf_entries')
      .select('book_id, slug, title, authors, cover_url')
      .eq('user_id', me)
      .eq('status', 'owned')
      .eq('available_for_trade', true)
      .order('title', { ascending: true })
      .limit(200);
    return (data ?? []).flatMap((row) =>
      row.book_id && row.slug && row.title
        ? [
            {
              id: row.book_id,
              slug: row.slug,
              title: row.title,
              authors: row.authors ?? [],
              cover_url: row.cover_url,
            },
          ]
        : [],
    );
  }

  /** Received requests waiting for the signed-in reader's answer (the menu badge). */
  async incomingCount(): Promise<number> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return 0;
    const { count } = await this.supabase.db
      .from('trade_requests')
      .select('id', { count: 'exact', head: true })
      .eq('owner_id', me)
      .eq('status', 'pending');
    return count ?? 0;
  }

  /** The signed-in reader's own trade contact ('' when there is none). */
  async contact(): Promise<string> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return '';
    return this.supabase.cached(`contact.${me}`, async () => {
      const { data } = await this.supabase.db
        .from('trade_contacts')
        .select('contact')
        .eq('user_id', me)
        .maybeSingle();
      return data?.contact ?? '';
    });
  }

  /** Saves the contact; an empty one deletes it. */
  async saveContact(contact: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    const value = contact.trim();
    const table = this.supabase.db.from('trade_contacts');
    const { error } = value
      ? await table.upsert({ user_id: me, contact: value })
      : await table.delete().eq('user_id', me);
    return !error;
  }

  private async setStatus(
    id: string,
    status: TradeStatus,
    actor: 'owner_id' | 'requester_id',
  ): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    const { error, count } = await this.supabase.db
      .from('trade_requests')
      .update({ status }, { count: 'exact' })
      .eq('id', id)
      .eq(actor, me)
      .eq('status', 'pending');
    return !error && count === 1;
  }
}

interface CardRow {
  id: string;
  status: TradeStatus;
  direction: TradeDirection;
  note: string | null;
  created_at: string;
  book_id: string;
  book_slug: string;
  book_title: string;
  book_authors: string[] | null;
  book_cover_url: string | null;
  offered_book_id: string | null;
  offered_slug: string | null;
  offered_title: string | null;
  offered_authors: string[] | null;
  offered_cover_url: string | null;
  other_id: string;
  other_username: string | null;
  other_display_name: string | null;
  other_city: string | null;
  other_avatar_url: string | null;
  other_contact: string | null;
}

function toCard(row: CardRow): TradeCard {
  return {
    id: row.id,
    status: row.status,
    direction: row.direction,
    note: row.note,
    created_at: row.created_at,
    book: {
      id: row.book_id,
      slug: row.book_slug,
      title: row.book_title,
      authors: row.book_authors ?? [],
      cover_url: row.book_cover_url,
    },
    offered:
      row.offered_book_id && row.offered_slug && row.offered_title
        ? {
            id: row.offered_book_id,
            slug: row.offered_slug,
            title: row.offered_title,
            authors: row.offered_authors ?? [],
            cover_url: row.offered_cover_url,
          }
        : null,
    other: {
      id: row.other_id,
      username: row.other_username ?? '',
      display_name: row.other_display_name ?? '',
      city: row.other_city,
      avatar_url: row.other_avatar_url,
    },
    contact: row.other_contact,
  };
}
