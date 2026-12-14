import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { Supabase } from '../supabase/supabase';

/** A reader the signed-in reader blocked. */
export interface BlockedReader {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  since: string;
}

interface BlockRow {
  created_at: string;
  reader: {
    id: string;
    username: string | null;
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };

/**
 * Blocking (table blocks). Only the blocker sees a block; the database then deletes the
 * friendship between the two, ends their pending trade requests and refuses messages, friend
 * requests and trade requests in both directions. Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Blocks {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** Blocks a reader; true when it was stored (or the reader was already blocked). */
  async block(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === readerId) return false;
    const { error } = await this.supabase.db
      .from('blocks')
      .insert({ blocker_id: me, blocked_id: readerId });
    // 23505: already blocked (e.g. in another tab)
    return !error || error.code === '23505';
  }

  async unblock(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    const { error } = await this.supabase.db
      .from('blocks')
      .delete()
      .eq('blocker_id', me)
      .eq('blocked_id', readerId);
    return !error;
  }

  /** Whether the signed-in reader blocked this reader. */
  async isBlocked(readerId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === readerId || !this.supabase.client) return false;
    return this.supabase.cached(`blocked.${me}.${readerId}`, async () => {
      const { data } = await this.supabase.db
        .from('blocks')
        .select('blocked_id')
        .eq('blocker_id', me)
        .eq('blocked_id', readerId)
        .maybeSingle();
      return !!data;
    });
  }

  /** One page of blocked readers, the latest block first. */
  async list(page: PageRequest): Promise<Page<BlockedReader>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`blocks.${me}.${page.offset}`, async () => {
      const { data, error, count } = await this.supabase.db
        .from('blocks')
        .select(
          'created_at, reader:profiles!blocks_blocked_id_fkey(id, username, display_name, avatar_url)',
          {
            count: 'exact',
          },
        )
        .eq('blocker_id', me)
        .order('created_at', { ascending: false })
        .order('blocked_id', { ascending: true })
        .range(...rangeOf(page));
      if (error) throw error;
      return toPage(toBlockedReaders((data ?? []) as unknown as BlockRow[]), page.limit, count);
    });
  }
}

export function toBlockedReaders(rows: BlockRow[]): BlockedReader[] {
  return rows.flatMap((row) =>
    row.reader?.username
      ? [
          {
            id: row.reader.id,
            username: row.reader.username,
            display_name: row.reader.display_name ?? '',
            avatar_url: row.reader.avatar_url,
            since: row.created_at,
          },
        ]
      : [],
  );
}
