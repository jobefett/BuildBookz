import { Injectable, inject } from '@angular/core';

import { Auth } from '../auth/auth';
import { type Page, type PageRequest, rangeOf, toPage } from '../data/paged';
import { throwTooMany } from '../data/too-many';
import { Supabase } from '../supabase/supabase';

/** One message; a deleted one has no body and a `deleted_at`. */
export interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** A conversation on the messages page: the other reader and the last message. */
export interface Conversation {
  /** The other reader's id. */
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  last_body: string | null;
  last_mine: boolean;
  last_deleted: boolean;
  last_at: string;
  unread_count: number;
  /** The signed-in reader blocked the other reader. */
  blocked: boolean;
}

const EMPTY_PAGE: Page<never> = { rows: [], hasMore: false, total: 0 };
const MESSAGE_COLUMNS = 'id, sender_id, recipient_id, body, created_at, deleted_at';

/**
 * Messages between two readers (table messages, functions my_conversations(),
 * can_message(), mark_conversation_read(), unread_message_count()). Only friends and readers
 * who share a trade request write to each other, and never across a block; the database
 * decides. Guests get empty answers.
 */
@Injectable({ providedIn: 'root' })
export class Messages {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  /** One page of conversations, the most recent first. */
  async conversations(page: PageRequest): Promise<Page<Conversation>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`conversations.${me}.${page.offset}`, async () => {
      const { data, error, count } = await this.supabase.db
        .rpc('my_conversations', undefined, { count: 'exact' })
        .order('last_at', { ascending: false })
        .order('username', { ascending: true })
        .range(...rangeOf(page));
      if (error) throw error;
      return toPage((data ?? []) as Conversation[], page.limit, count);
    });
  }

  /** One page of the conversation with another reader, the newest message first. */
  async thread(otherId: string, page: PageRequest): Promise<Page<Message>> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return EMPTY_PAGE;
    return this.supabase.cached(`thread.${me}.${otherId}.${page.offset}`, async () => {
      const { data, error } = await this.supabase.db
        .from('messages')
        .select(MESSAGE_COLUMNS)
        .or(
          `and(sender_id.eq.${me},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${me})`,
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(...rangeOf(page));
      if (error) throw error;
      return toPage((data ?? []) as Message[], page.limit);
    });
  }

  /**
   * Sends a message; the stored message, or null when the database refused it. Throws when the
   * reader sent too many.
   */
  async send(otherId: string, body: string): Promise<Message | null> {
    const me = this.auth.user()?.id;
    const text = body.trim();
    if (!me || me === otherId || !text) return null;
    const { data, error } = await this.supabase.db
      .from('messages')
      .insert({ sender_id: me, recipient_id: otherId, body: text })
      .select(MESSAGE_COLUMNS)
      .single();
    throwTooMany(error);
    return error || !data ? null : (data as Message);
  }

  /** Deletes one of the signed-in reader's own messages (its text goes, a marker stays). */
  async remove(id: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me) return false;
    // the database sets the time itself
    const { error, count } = await this.supabase.db
      .from('messages')
      .update({ deleted_at: new Date().toISOString() }, { count: 'exact' })
      .eq('id', id)
      .eq('sender_id', me)
      .is('deleted_at', null);
    return !error && count === 1;
  }

  /** Marks the conversation read (the database ignores it when nothing new arrived). */
  async markRead(otherId: string): Promise<void> {
    if (!this.auth.user() || !this.supabase.client) return;
    await this.supabase.db.rpc('mark_conversation_read', { other: otherId });
  }

  /** Whether the signed-in reader may write to this reader now. */
  async canMessage(otherId: string): Promise<boolean> {
    const me = this.auth.user()?.id;
    if (!me || me === otherId || !this.supabase.client) return false;
    return this.supabase.cached(`canMessage.${me}.${otherId}`, async () => {
      const { data } = await this.supabase.db.rpc('can_message', { other: otherId });
      return data === true;
    });
  }

  /** When the other reader last read this conversation (null: never). */
  async seenAt(otherId: string): Promise<string | null> {
    const me = this.auth.user()?.id;
    if (!me || !this.supabase.client) return null;
    return this.supabase.cached(`seen.${me}.${otherId}`, async () => {
      const { data } = await this.supabase.db
        .from('conversation_reads')
        .select('read_at')
        .eq('user_id', otherId)
        .eq('other_id', me)
        .maybeSingle();
      return data?.read_at ?? null;
    });
  }

  /** Unread messages for the menu badge. */
  async unreadCount(): Promise<number> {
    if (!this.auth.user() || !this.supabase.client) return 0;
    const { data } = await this.supabase.db.rpc('unread_message_count');
    return typeof data === 'number' ? data : 0;
  }
}

/** A message from a Realtime payload, or null when it does not look like one. */
export function toMessage(value: unknown): Message | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const text = (key: string) => (typeof row[key] === 'string' ? (row[key] as string) : null);
  const id = text('id');
  const sender = text('sender_id');
  const recipient = text('recipient_id');
  const created = text('created_at');
  if (!id || !sender || !recipient || !created) return null;
  return {
    id,
    sender_id: sender,
    recipient_id: recipient,
    body: text('body'),
    created_at: created,
    deleted_at: text('deleted_at'),
  };
}

/**
 * The conversation as shown, oldest first: the loaded pages (newest first) plus messages that
 * arrived live, each message once, with deletions that arrived live applied.
 */
export function mergeThread(
  pages: readonly Message[],
  live: readonly Message[],
  deleted: ReadonlyMap<string, string>,
): Message[] {
  const byId = new Map<string, Message>();
  for (const message of [...pages, ...live]) byId.set(message.id, message);
  return [...byId.values()]
    .map((message) => {
      const when = deleted.get(message.id);
      return when && !message.deleted_at ? { ...message, body: null, deleted_at: when } : message;
    })
    .sort((a, b) => compareTime(a.created_at, b.created_at) || a.id.localeCompare(b.id));
}

/** The last message the signed-in reader sent, if the other reader has read it ("Seen"). */
export function seenMessageId(
  thread: readonly Message[],
  me: string,
  seenAt: string | null,
): string | null {
  if (!seenAt) return null;
  for (let index = thread.length - 1; index >= 0; index--) {
    const message = thread[index];
    if (message.sender_id !== me) continue;
    return compareTime(message.created_at, seenAt) <= 0 ? message.id : null;
  }
  return null;
}

function compareTime(a: string, b: string): number {
  return Date.parse(a) - Date.parse(b);
}
