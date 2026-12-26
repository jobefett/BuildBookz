import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Condition, toCondition } from '../books/conditions';
import { editionLine } from '../books/edition-name';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { throwTooMany } from '../data/too-many';
import { Supabase } from '../supabase/supabase';
import { NONE_WAITING, type TradesWaiting, tradesWaiting } from './trades-waiting';

export type { TradesWaiting } from './trades-waiting';

export type TradeStatus =
  'pending' | 'accepted' | 'declined' | 'cancelled' | 'completed' | 'failed';
/** Why a reader says an accepted trade did not happen. */
export type FailReason = 'condition' | 'wrong_book' | 'no_show' | 'quit' | 'other';
export const FAIL_REASONS: readonly FailReason[] = [
  'condition',
  'wrong_book',
  'no_show',
  'quit',
  'other',
];
/** received: the other reader started the request; sent: the signed-in reader did. */
export type TradeDirection = 'received' | 'sent';
/** owner: gives the book; requester: receives it (and may give a book in return). */
export type TradeRole = 'owner' | 'requester';

export interface TradeBook {
  id: string;
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  cover_c1: string | null;
  cover_c2: string | null;
  drawn?: unknown;
  pages: number | null;
  /** "Berkley, 1978", where it matters which edition this is. */
  edition?: string | null;
}

/** One copy of a trade, as it stands on its giver's shelf now. */
export type TradeCopy = TradeBook & {
  /** The trade is open and the giver still has the copy. */
  kept: boolean;
  condition: Condition | null;
};

/** A trade request as one side sees it: the books, the other reader and, once accepted, their contact. */
export interface TradeCard {
  id: string;
  status: TradeStatus;
  /** Nothing goes back for the book: asked for as a gift, or given away by its owner. */
  gift: boolean;
  /** The requester chose the book they give in answer to the owner's offer. */
  answered: boolean;
  /** Why the trade did not happen, and whether the signed-in reader said so. */
  failure: { byMe: boolean; reason: FailReason; note: string | null } | null;
  direction: TradeDirection;
  /** The signed-in reader's side: owner gives `book`, requester receives it. */
  role: TradeRole;
  /** Who started the request: the requester asked, or the owner offered. */
  initiator: TradeRole;
  /** Whether the signed-in reader / the other reader confirmed the trade was done. */
  myDone: boolean;
  otherDone: boolean;
  note: string | null;
  created_at: string;
  book: TradeCopy;
  offered: TradeCopy | null;
  other: {
    id: string;
    username: string;
    display_name: string;
    city: string | null;
    avatar_url: string | null;
  };
  contact: string | null;
}

/** A request offers one of the reader's books, or asks for the book as a gift. */
export interface TradeRequestInput {
  ownerId: string;
  bookId: string;
  offeredBookId?: string | null;
  gift?: boolean;
  note?: string | null;
}

/**
 * An owner's offer: a gift, one of the other reader's trade books in return, or neither (the
 * other reader then chooses one of their own books when they answer).
 */
export interface TradeOfferInput {
  offeredBookId?: string | null;
  gift?: boolean;
  note?: string | null;
}

/** One of a reader's own books that they may give in a trade. */
export type OwnBook = TradeBook & {
  forTrade: boolean;
  condition: Condition | null;
};

/**
 * The signed-in reader's open (pending) requests, keyed by pairKey(other reader, book): asked
 * holds those where they would receive the book, offered those where they would give it; the
 * value says who started the request.
 */
export interface OpenRequests {
  asked: Map<string, TradeRole>;
  offered: Map<string, TradeRole>;
}

/** The key of a reader and a book in OpenRequests. */
export function pairKey(readerId: string, bookId: string): string {
  return `${readerId}|${bookId}`;
}

/** A book on the signed-in reader's wishlist that somebody offers for trade. */
export interface WishedOffer {
  book: TradeBook;
  /** What the owner's copy is like, when they said so. */
  condition: Condition | null;
  /** One owner; the one the reader already has an open request with comes first. */
  owner: {
    id: string;
    username: string;
    display_name: string;
    city: string | null;
    avatar_url: string | null;
  };
  /** How many more readers offer the same book. */
  otherOwners: number;
  /** Who started the open request with this owner about the book, if there is one. */
  asked: TradeRole | null;
}

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };
const NO_OPEN: OpenRequests = { asked: new Map(), offered: new Map() };
const SHELF_COLUMNS =
  'book_id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages, available_for_trade, condition, publisher, published_year, edition_count';

/**
 * Trade requests (table trade_requests, view trade_cards) and the reader's own trade contact
 * (table trade_contacts). Only the two readers of a request see it; the contact of the other
 * side appears once a request between them was accepted. Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Trades {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /**
   * Asks an owner for a book they offer for trade, with a book in return or as a gift; true when
   * it was stored. Throws when the reader sent too many.
   */
  async request(input: TradeRequestInput): Promise<boolean> {
    const me = this.auth.user()?.id;
    const offered = input.gift ? null : input.offeredBookId || null;
    if (!me || me === input.ownerId || (!offered && !input.gift)) return false;
    const { error } = await this.supabase.db.from('trade_requests').insert({
      requester_id: me,
      owner_id: input.ownerId,
      book_id: input.bookId,
      offered_book_id: offered,
      gift: !offered,
      note: input.note?.trim() || null,
    });
    throwTooMany(error);
    return !error;
  }

  /**
   * The owner offers a book they own to a reader who wishes for it; true when it was stored.
   * Throws when the reader sent too many.
   */
  async offer(requesterId: string, bookId: string, input: TradeOfferInput = {}): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === requesterId) return false;
    const gift = !!input.gift;
    const { error } = await this.supabase.db.from('trade_requests').insert({
      requester_id: requesterId,
      owner_id: me,
      book_id: bookId,
      initiator: 'owner',
      offered_book_id: gift ? null : input.offeredBookId || null,
      gift,
      note: input.note?.trim() || null,
    });
    throwTooMany(error);
    return !error;
  }

  /**
   * The reader a request was made to accepts or declines it; the owner accepts or declines the
   * book chosen in answer to their offer (RLS checks the side).
   */
  respond(id: string, answer: 'accepted' | 'declined'): Promise<boolean> {
    return this.setStatus(id, answer);
  }

  /** The reader answers an owner's offer with the book they give in return. */
  async answer(id: string, bookId: string): Promise<boolean> {
    if (!this.auth.user()) return false;
    const { error, count } = await this.supabase.db
      .from('trade_requests')
      .update({ offered_book_id: bookId }, { count: 'exact' })
      .eq('id', id)
      .eq('status', 'pending')
      .is('offered_book_id', null);
    return !error && count === 1;
  }

  /** Either side of an accepted trade says it did not happen; it ends for both. */
  async fail(id: string, reason: FailReason, note?: string | null): Promise<boolean> {
    if (!this.auth.user()) return false;
    const { error, count } = await this.supabase.db
      .from('trade_requests')
      .update(
        {
          status: 'failed',
          failed_reason: reason,
          failed_note: reason === 'other' ? note?.trim() || null : null,
        },
        { count: 'exact' },
      )
      .eq('id', id)
      .eq('status', 'accepted');
    return !error && count === 1;
  }

  /** The reader who started a request takes it back (RLS checks the side). */
  cancel(id: string): Promise<boolean> {
    return this.setStatus(id, 'cancelled');
  }

  /**
   * The signed-in reader confirms an accepted trade is done: the database moves the books on
   * their own shelf. Answers the new status, or null when it failed.
   */
  async complete(id: string): Promise<TradeStatus | null> {
    if (!this.auth.user()) return null;
    const { data, error } = await this.supabase.db.rpc('complete_trade', { trade: id });
    return error ? null : (data as TradeStatus);
  }

  /** Wished books that somebody offers for trade, the newest offer first, with the full count. */
  async wishedOffers(page: PageRequest): Promise<Page<WishedOffer>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`offers.wished.${me}.${page.offset}`, async () => {
      const { data, count } = await this.supabase.db
        .rpc('wished_offers', {}, { count: 'exact' })
        .order('offered_at', { ascending: false })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      const rows = (data ?? []).map((row): WishedOffer => ({
        book: {
          id: row.id,
          slug: row.slug,
          title: row.title,
          authors: row.authors,
          cover_url: row.cover_url,
          cover_c1: row.cover_c1,
          cover_c2: row.cover_c2,
          drawn: row.drawn,
          pages: row.pages,
        },
        condition: toCondition(row.condition),
        owner: {
          id: row.owner_id,
          username: row.owner_username,
          display_name: row.owner_display_name,
          city: row.owner_city,
          avatar_url: row.owner_avatar_url,
        },
        otherOwners: row.other_owners,
        asked: (row.open_initiator as TradeRole | null) ?? null,
      }));
      return toPage(rows, page.limit, count);
    });
  }

  /** One page of received or sent requests, newest first. */
  async list(direction: TradeDirection, page: PageRequest): Promise<Page<TradeCard>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`trades.${me}.${direction}.${page.offset}`, async () => {
      const { data, error } = await this.supabase.db
        .from('trade_cards')
        .select('*') // the view has exactly what a card shows
        .eq('direction', direction)
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(...rangeOf(page));
      if (error) throw error;
      return toPage(((data ?? []) as unknown as CardRow[]).map(toCard), page.limit);
    });
  }

  /** The signed-in reader's open requests, optionally for one book only. */
  async open(bookId?: string): Promise<OpenRequests> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return NO_OPEN;
    const rows = await this.supabase.cached(`trades.open.${me}.${bookId ?? 'all'}`, async () => {
      let query = this.supabase.db
        .from('trade_requests')
        .select('owner_id, requester_id, book_id, initiator')
        .eq('status', 'pending');
      if (bookId) query = query.eq('book_id', bookId);
      const { data } = await query.limit(500);
      return data ?? [];
    });
    const open: OpenRequests = { asked: new Map(), offered: new Map() };
    for (const row of rows) {
      const initiator = row.initiator === 'owner' ? 'owner' : 'requester';
      if (row.requester_id === me) open.asked.set(pairKey(row.owner_id, row.book_id), initiator);
      else open.offered.set(pairKey(row.requester_id, row.book_id), initiator);
    }
    return open;
  }

  /** How many requests and offers the signed-in reader has sent, whatever became of them. */
  async sentCount(): Promise<number> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return 0;
    return this.supabase.cached(`trades.sent.${me}`, async () => {
      const { count } = await this.supabase.db
        .from('trade_requests')
        .select('id', { count: 'exact', head: true })
        .or(
          `and(initiator.eq.requester,requester_id.eq.${me}),and(initiator.eq.owner,owner_id.eq.${me})`,
        );
      return count ?? 0;
    });
  }

  /**
   * Every book the signed-in reader owns, to give in return: those offered for trade first, then
   * by title.
   */
  async myBooks(): Promise<OwnBook[]> {
    const me = this.auth.user()?.id;
    return me ? this.ownBooks(me, false) : [];
  }

  /** The books another reader offers for trade, for an owner to ask for one of them, by title. */
  async tradeBooksOf(readerId: string): Promise<OwnBook[]> {
    return this.auth.user() ? this.ownBooks(readerId, true) : [];
  }

  private async ownBooks(readerId: string, onlyForTrade: boolean): Promise<OwnBook[]> {
    if (!this.supabase.client) return [];
    let query = this.supabase.db
      .from('shelf_entries')
      .select(SHELF_COLUMNS)
      .eq('user_id', readerId)
      .eq('status', 'owned');
    if (onlyForTrade) query = query.eq('available_for_trade', true);
    const { data } = await query
      .order('available_for_trade', { ascending: false })
      .order('title', { ascending: true })
      .limit(500);
    return (data ?? []).flatMap(
      ({
        book_id,
        slug,
        title,
        authors,
        available_for_trade,
        condition,
        publisher,
        published_year,
        edition_count,
        ...look
      }) =>
        book_id && slug && title
          ? [
              {
                id: book_id,
                slug,
                title,
                authors: authors ?? [],
                ...look,
                edition:
                  (edition_count ?? 0) > 1 ? editionLine({ publisher, published_year }) : null,
                forTrade: !!available_for_trade,
                condition: toCondition(condition),
              },
            ]
          : [],
    );
  }

  /** The signed-in reader's offers from before conditions existed: nothing says what they are like. */
  async withoutCondition(): Promise<TradeBook[]> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return [];
    return this.supabase.cached(`trades.unsaid.${me}`, async () => {
      const { data } = await this.supabase.db
        .from('shelf_entries')
        .select('book_id, slug, title, authors, cover_url, cover_c1, cover_c2, drawn, pages')
        .eq('user_id', me)
        .eq('status', 'owned')
        .eq('available_for_trade', true)
        .is('condition', null)
        .order('title', { ascending: true })
        .limit(200);
      return (data ?? []).flatMap(({ book_id, slug, title, authors, ...look }) =>
        book_id && slug && title
          ? [{ id: book_id, slug, title, authors: authors ?? [], ...look }]
          : [],
      );
    });
  }

  /**
   * What waits for the signed-in reader (the menu badge): requests and offers to answer
   * (received), and books other readers chose in answer to the reader's offers (sent).
   */
  async waiting(): Promise<TradesWaiting> {
    const me = this.auth.user()?.id;
    return me ? tradesWaiting(this.supabase, me) : NONE_WAITING;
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

  private async setStatus(id: string, status: TradeStatus): Promise<boolean> {
    if (!this.auth.user()) return false;
    const { error, count } = await this.supabase.db
      .from('trade_requests')
      .update({ status }, { count: 'exact' })
      .eq('id', id)
      .eq('status', 'pending');
    return !error && count === 1;
  }
}

interface CardRow {
  id: string;
  status: TradeStatus;
  gift: boolean | null;
  answered: boolean | null;
  failed_by_me: boolean | null;
  failed_reason: string | null;
  failed_note: string | null;
  direction: TradeDirection;
  my_role: TradeRole;
  initiator: TradeRole;
  my_done: boolean | null;
  other_done: boolean | null;
  note: string | null;
  created_at: string;
  book_id: string;
  book_slug: string;
  book_title: string;
  book_authors: string[] | null;
  book_cover_url: string | null;
  book_cover_c1: string | null;
  book_cover_c2: string | null;
  book_drawn: unknown;
  book_pages: number | null;
  book_publisher: string | null;
  book_year: number | null;
  book_kept: boolean | null;
  book_condition: string | null;
  offered_book_id: string | null;
  offered_slug: string | null;
  offered_title: string | null;
  offered_authors: string[] | null;
  offered_cover_url: string | null;
  offered_cover_c1: string | null;
  offered_cover_c2: string | null;
  offered_drawn: unknown;
  offered_pages: number | null;
  offered_publisher: string | null;
  offered_year: number | null;
  offered_kept: boolean | null;
  offered_condition: string | null;
  other_id: string;
  other_username: string | null;
  other_display_name: string | null;
  other_city: string | null;
  other_avatar_url: string | null;
  other_contact: string | null;
}

function toFailReason(value: string | null): FailReason | null {
  return FAIL_REASONS.find((reason) => reason === value) ?? null;
}

function toCard(row: CardRow): TradeCard {
  const reason = row.status === 'failed' ? toFailReason(row.failed_reason) : null;
  return {
    id: row.id,
    status: row.status,
    gift: !!row.gift,
    answered: !!row.answered,
    failure: reason ? { byMe: !!row.failed_by_me, reason, note: row.failed_note } : null,
    direction: row.direction,
    role: row.my_role,
    initiator: row.initiator,
    myDone: !!row.my_done,
    otherDone: !!row.other_done,
    note: row.note,
    created_at: row.created_at,
    book: {
      id: row.book_id,
      slug: row.book_slug,
      title: row.book_title,
      authors: row.book_authors ?? [],
      cover_url: row.book_cover_url,
      cover_c1: row.book_cover_c1,
      cover_c2: row.book_cover_c2,
      drawn: row.book_drawn,
      pages: row.book_pages,
      edition: editionLine({ publisher: row.book_publisher, published_year: row.book_year }),
      kept: !!row.book_kept,
      condition: toCondition(row.book_condition),
    },
    offered:
      row.offered_book_id && row.offered_slug && row.offered_title
        ? {
            id: row.offered_book_id,
            slug: row.offered_slug,
            title: row.offered_title,
            authors: row.offered_authors ?? [],
            cover_url: row.offered_cover_url,
            cover_c1: row.offered_cover_c1,
            cover_c2: row.offered_cover_c2,
            drawn: row.offered_drawn,
            pages: row.offered_pages,
            edition: editionLine({
              publisher: row.offered_publisher,
              published_year: row.offered_year,
            }),
            kept: !!row.offered_kept,
            condition: toCondition(row.offered_condition),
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
