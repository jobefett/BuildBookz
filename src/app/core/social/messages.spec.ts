import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Blocks, toBlockedReaders } from './blocks';
import { Friends } from './friends';
import { parseLiveEvent } from './live';
import { type Message, Messages, mergeThread, seenMessageId } from './messages';

/** Records the PostgREST calls and answers every awaited query with `result`. */
function fakeDb(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  const names = ['from', 'rpc', 'select', 'insert', 'update', 'delete', 'eq', 'or', 'in', 'is'];
  for (const name of [...names, 'order', 'range', 'limit', 'single', 'maybeSingle']) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return builder;
    };
  }
  builder['then'] = (resolve: (value: unknown) => void) => resolve(result);
  return { db: builder, calls };
}

function setup(result: unknown, userId: string | null = 'me') {
  const { db, calls } = fakeDb(result);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: Supabase,
        useValue: { db, client: db, cached: (_k: string, f: () => unknown) => f() },
      },
      { provide: Auth, useValue: { user: signal(userId ? { id: userId, email: null } : null) } },
    ],
  });
  return {
    messages: TestBed.inject(Messages),
    blocks: TestBed.inject(Blocks),
    friends: TestBed.inject(Friends),
    calls,
  };
}

function message(
  id: string,
  sender: string,
  minute: number,
  extra: Partial<Message> = {},
): Message {
  return {
    id,
    sender_id: sender,
    recipient_id: sender === 'me' ? 'other' : 'me',
    body: `text ${id}`,
    created_at: `2026-12-14T10:${String(minute).padStart(2, '0')}:00.000000+00:00`,
    deleted_at: null,
    ...extra,
  };
}

describe('Messages', () => {
  it('sends trimmed text in the signed-in reader’s own name', async () => {
    const stored = message('m1', 'me', 1);
    const { messages, calls } = setup({ data: stored, error: null });
    expect(await messages.send('other', '  Zdravo  ')).toEqual(stored);
    expect(calls).toContainEqual([
      'insert',
      [{ sender_id: 'me', recipient_id: 'other', body: 'Zdravo' }],
    ]);
    expect(await messages.send('other', '   ')).toBeNull();
    expect(await messages.send('me', 'Sebi')).toBeNull();
  });

  it('reports a message the database refused', async () => {
    const { messages } = setup({ data: null, error: { code: '42501' } });
    expect(await messages.send('stranger', 'Zdravo')).toBeNull();
  });

  it('tells a page that the reader sent too many', async () => {
    const refusal = { code: 'PT429', details: '60' };
    const { messages } = setup({ data: null, error: refusal });
    await expect(messages.send('other', 'Zdravo')).rejects.toBe(refusal);
  });

  it('reads one conversation in both directions, newest first', async () => {
    const { messages, calls } = setup({ data: [message('m2', 'other', 2)], error: null });
    const page = await messages.thread('other', { offset: 0, limit: 30 });
    expect(page.rows.map((m) => m.id)).toEqual(['m2']);
    expect(calls).toContainEqual([
      'or',
      ['and(sender_id.eq.me,recipient_id.eq.other),and(sender_id.eq.other,recipient_id.eq.me)'],
    ]);
    expect(calls).toContainEqual(['order', ['created_at', { ascending: false }]]);
    expect(calls).toContainEqual(['range', [0, 30]]);
  });

  it('deletes only the reader’s own message that is not deleted yet', async () => {
    const { messages, calls } = setup({ error: null, count: 1 });
    expect(await messages.remove('m1')).toBe(true);
    expect(calls).toContainEqual(['eq', ['sender_id', 'me']]);
    expect(calls).toContainEqual(['is', ['deleted_at', null]]);
  });

  it('asks the database who may write and marks conversations read', async () => {
    const { messages, calls } = setup({ data: true, error: null });
    expect(await messages.canMessage('other')).toBe(true);
    expect(calls).toContainEqual(['rpc', ['can_message', { other: 'other' }]]);
    await messages.markRead('other');
    expect(calls).toContainEqual(['rpc', ['mark_conversation_read', { other: 'other' }]]);
  });

  it('counts unread messages for the menu', async () => {
    const { messages } = setup({ data: 3, error: null });
    expect(await messages.unreadCount()).toBe(3);
  });

  it('does nothing for guests', async () => {
    const { messages, calls } = setup({ data: true, error: null, count: 1 }, null);
    expect(await messages.send('other', 'Zdravo')).toBeNull();
    expect(await messages.remove('m1')).toBe(false);
    expect(await messages.canMessage('other')).toBe(false);
    expect(await messages.unreadCount()).toBe(0);
    expect((await messages.conversations({ offset: 0, limit: 20 })).rows).toEqual([]);
    expect(calls).toEqual([]);
  });
});

describe('Blocks', () => {
  it('blocks and unblocks in the signed-in reader’s own name', async () => {
    const { blocks, calls } = setup({ error: null });
    expect(await blocks.block('other')).toBe(true);
    expect(calls).toContainEqual(['insert', [{ blocker_id: 'me', blocked_id: 'other' }]]);
    expect(await blocks.unblock('other')).toBe(true);
    expect(calls).toContainEqual(['eq', ['blocker_id', 'me']]);
    expect(await blocks.block('me')).toBe(false);
  });

  it('treats a block that already exists as done', async () => {
    const { blocks } = setup({ error: { code: '23505' } });
    expect(await blocks.block('other')).toBe(true);
  });

  it('lists blocked readers who have a username', () => {
    expect(
      toBlockedReaders([
        {
          created_at: '2026-12-14T10:00:00Z',
          reader: { id: 'a', username: 'ana', display_name: null, avatar_url: null },
        },
        {
          created_at: '2026-12-13T10:00:00Z',
          reader: { id: 'b', username: null, display_name: 'B', avatar_url: null },
        },
        { created_at: '2026-12-12T10:00:00Z', reader: null },
      ]),
    ).toEqual([
      {
        id: 'a',
        username: 'ana',
        display_name: '',
        avatar_url: null,
        since: '2026-12-14T10:00:00Z',
      },
    ]);
  });

  it('shows a reader the signed-in reader blocked as blocked', async () => {
    const { friends } = setup({ data: [{ blocked_id: 'b' }] });
    expect((await friends.relationsFor(['b'])).get('b')).toBe('blocked');
  });
});

describe('live events', () => {
  it('turns broadcasts into typed events', () => {
    const row = message('m1', 'other', 1);
    expect(parseLiveEvent('message', row)).toEqual({ type: 'message', message: row });
    expect(
      parseLiveEvent('message_deleted', {
        id: 'm1',
        sender_id: 'other',
        recipient_id: 'me',
        deleted_at: '2026-12-14T10:05:00Z',
      }),
    ).toEqual({
      type: 'message_deleted',
      id: 'm1',
      sender_id: 'other',
      recipient_id: 'me',
      deleted_at: '2026-12-14T10:05:00Z',
    });
    expect(
      parseLiveEvent('read', { user_id: 'other', other_id: 'me', read_at: '2026-12-14T10:06:00Z' }),
    ).toEqual({ type: 'read', user_id: 'other', other_id: 'me', read_at: '2026-12-14T10:06:00Z' });
    expect(parseLiveEvent('badges', { source: 'friendships', id: 'x' })).toEqual({
      type: 'badges',
    });
  });

  it('ignores anything unexpected', () => {
    expect(parseLiveEvent('message', { id: 'm1' })).toBeNull();
    expect(parseLiveEvent('read', null)).toBeNull();
    expect(parseLiveEvent('presence', {})).toBeNull();
  });
});

describe('the conversation as shown', () => {
  it('puts pages and live messages in time order, each once', () => {
    const pages = [message('m3', 'other', 3), message('m2', 'me', 2), message('m1', 'other', 1)];
    const live = [message('m3', 'other', 3), message('m4', 'me', 4)];
    expect(mergeThread(pages, live, new Map()).map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
  });

  it('applies deletions that arrived live', () => {
    const shown = mergeThread(
      [message('m1', 'me', 1)],
      [],
      new Map([['m1', '2026-12-14T10:09:00Z']]),
    );
    expect(shown[0]).toMatchObject({ id: 'm1', body: null, deleted_at: '2026-12-14T10:09:00Z' });
  });

  it('marks the reader’s last message seen once the other reader read past it', () => {
    const thread = [message('m1', 'me', 1), message('m2', 'other', 2), message('m3', 'me', 3)];
    expect(seenMessageId(thread, 'me', '2026-12-14T10:04:00Z')).toBe('m3');
    expect(seenMessageId(thread, 'me', '2026-12-14T10:02:30Z')).toBeNull();
    expect(seenMessageId(thread, 'me', null)).toBeNull();
    expect(seenMessageId([message('m2', 'other', 2)], 'me', '2026-12-14T10:04:00Z')).toBeNull();
  });
});
