import { Injectable, PLATFORM_ID, effect, inject, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { Subject } from 'rxjs';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { type Message, toMessage } from './messages';

/** What the database broadcasts to a reader's private topic (see the messages migration). */
export type LiveEvent =
  | { type: 'message'; message: Message }
  | {
      type: 'message_deleted';
      id: string;
      sender_id: string;
      recipient_id: string;
      deleted_at: string;
    }
  | { type: 'read'; user_id: string; other_id: string; read_at: string }
  /** A friend or trade request changed: the menu counts may have. */
  | { type: 'badges' }
  /** The connection came back: events may have been missed, so ask the database again. */
  | { type: 'resync' };

/**
 * Live updates through Supabase Realtime: while a reader is signed in, the browser listens on
 * their private broadcast topic `user:<id>` (a policy on realtime.messages lets nobody else
 * listen there, and only database triggers send). Nothing runs on the server.
 */
@Injectable({ providedIn: 'root' })
export class Live {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);
  private readonly subject = new Subject<LiveEvent>();
  private channel: RealtimeChannel | null = null;
  private listeningFor: string | null = null;

  readonly events = this.subject.asObservable();

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    effect(() => {
      const user = this.auth.user()?.id ?? null;
      untracked(() => void this.listen(user));
    });
  }

  private async listen(user: string | null): Promise<void> {
    const client = this.supabase.client;
    if (!client || user === this.listeningFor) return;
    this.listeningFor = user;
    if (this.channel) {
      const old = this.channel;
      this.channel = null;
      await client.removeChannel(old);
    }
    if (!user) return;

    // private channels are authorized with the reader's access token
    await client.realtime.setAuth();
    if (this.listeningFor !== user) return;
    let connected = false;
    this.channel = client
      .channel(`user:${user}`, { config: { private: true } })
      .on('broadcast', { event: '*' }, ({ event, payload }) => {
        const parsed = parseLiveEvent(event, payload);
        if (parsed) this.subject.next(parsed);
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        if (connected) this.subject.next({ type: 'resync' });
        connected = true;
      });
  }
}

/** A broadcast turned into an event, or null for anything unexpected. */
export function parseLiveEvent(event: string, payload: unknown): LiveEvent | null {
  const row = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const text = (key: string) => (typeof row[key] === 'string' ? (row[key] as string) : null);
  switch (event) {
    case 'message': {
      const message = toMessage(payload);
      return message ? { type: 'message', message } : null;
    }
    case 'message_deleted': {
      const [id, sender, recipient, when] = [
        text('id'),
        text('sender_id'),
        text('recipient_id'),
        text('deleted_at'),
      ];
      return id && sender && recipient && when
        ? {
            type: 'message_deleted',
            id,
            sender_id: sender,
            recipient_id: recipient,
            deleted_at: when,
          }
        : null;
    }
    case 'read': {
      const [user, other, when] = [text('user_id'), text('other_id'), text('read_at')];
      return user && other && when
        ? { type: 'read', user_id: user, other_id: other, read_at: when }
        : null;
    }
    case 'badges':
      return { type: 'badges' };
    default:
      return null;
  }
}
