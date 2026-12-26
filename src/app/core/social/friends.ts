import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { throwTooMany } from '../data/too-many';
import { Supabase } from '../supabase/supabase';

/**
 * How the signed-in reader stands with another reader; 'blocked' means the signed-in reader
 * blocked them (a block the other reader made is never visible).
 */
export type Relation = 'none' | 'sent' | 'incoming' | 'friend' | 'blocked';

/** A relation that has a friendships row. */
export type FriendRelation = 'sent' | 'incoming' | 'friend';

/** A reader on the friends page: a friend, or a request in either direction. */
export interface Connection {
  id: string;
  username: string;
  display_name: string;
  city: string | null;
  avatar_url: string | null;
  relation: FriendRelation;
  book_count: number;
  shared_count: number;
  since: string;
}

interface FriendshipRow {
  requester_id: string;
  addressee_id: string;
  status: string;
}

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };

/**
 * Friend requests and friendships (table friendships). Only the two readers see a row
 * (RLS); declining, withdrawing and unfriending all delete it. Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Friends {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** The relation to one reader ('none' for guests and for the reader themself). */
  async relation(readerId: string): Promise<Relation> {
    return (await this.relationsFor([readerId])).get(readerId) ?? 'none';
  }

  /** Relations to several readers (one list page) in one request; missing ids are 'none'. */
  async relationsFor(readerIds: string[]): Promise<Map<string, Relation>> {
    const me = this.auth.user()?.id;
    const result = new Map<string, Relation>();
    const others = readerIds.filter((id) => id !== me);
    if (!me || !others.length || !this.supabase.client) return result;
    const list = others.join(',');
    const { rows, blocked } = await this.supabase.cached(`relations.${me}.${list}`, async () => {
      // RLS only returns the caller's own rows, so "either side is one of these" is enough
      const [friendships, blocks] = await Promise.all([
        this.supabase.db
          .from('friendships')
          .select('requester_id, addressee_id, status')
          .or(`requester_id.in.(${list}),addressee_id.in.(${list})`),
        // only the blocker sees a block
        this.supabase.db.from('blocks').select('blocked_id').in('blocked_id', others),
      ]);
      return {
        rows: (friendships.data ?? []) as FriendshipRow[],
        blocked: ((blocks.data ?? []) as { blocked_id?: string }[]).flatMap((row) =>
          row.blocked_id ? [row.blocked_id] : [],
        ),
      };
    });
    for (const row of rows) {
      const other = row.requester_id === me ? row.addressee_id : row.requester_id;
      result.set(other, relationOf(row, me));
    }
    // blocking deleted the friendship, so a blocked reader has no row above
    for (const id of blocked) result.set(id, 'blocked');
    return result;
  }

  /** Sends a request; true when it was stored. Throws when the reader sent too many. */
  async request(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === readerId) return false;
    const { error } = await this.supabase.db
      .from('friendships')
      .insert({ requester_id: me, addressee_id: readerId });
    throwTooMany(error);
    return !error;
  }

  /** Accepts a request that reader sent to the signed-in reader. */
  async accept(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    const { error, count } = await this.supabase.db
      .from('friendships')
      .update({ status: 'accepted' }, { count: 'exact' })
      .eq('requester_id', readerId)
      .eq('addressee_id', me);
    return !error && count === 1;
  }

  /** Declines or withdraws a request, or ends a friendship (the row goes away either way). */
  async remove(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    const { error, count } = await this.supabase.db
      .from('friendships')
      .delete({ count: 'exact' })
      .or(
        `and(requester_id.eq.${me},addressee_id.eq.${readerId}),and(requester_id.eq.${readerId},addressee_id.eq.${me})`,
      );
    return !error && count === 1;
  }

  /** One page of friends (by name) or requests (newest first). */
  async list(relation: FriendRelation, page: PageRequest): Promise<Page<Connection>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`connections.${me}.${relation}.${page.offset}`, async () => {
      let query = this.supabase.db
        .rpc('my_connections', undefined, { count: 'exact' })
        .eq('relation', relation);
      query =
        relation === 'friend'
          ? query.order('display_name', { ascending: true }).order('username', { ascending: true })
          : query.order('since', { ascending: false }).order('username', { ascending: true });
      const { data, error, count } = await query.range(...rangeOf(page));
      if (error) throw error;
      return toPage((data ?? []) as Connection[], page.limit, count);
    });
  }

  /** Requests waiting for the signed-in reader's answer (the menu badge). */
  async incomingCount(): Promise<number> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return 0;
    const { count } = await this.supabase.db
      .from('friendships')
      .select('requester_id', { count: 'exact', head: true })
      .eq('addressee_id', me)
      .eq('status', 'pending');
    return count ?? 0;
  }
}

function relationOf(row: FriendshipRow, me: string): FriendRelation {
  if (row.status === 'accepted') return 'friend';
  return row.requester_id === me ? 'sent' : 'incoming';
}
