import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Friends } from './friends';
import { Trades, pairKey } from './trades';

/** Records the PostgREST calls and answers every awaited query with `result`. */
function fakeDb(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  const names = [
    'from',
    'rpc',
    'select',
    'insert',
    'update',
    'upsert',
    'delete',
    'eq',
    'or',
    'in',
    'is',
  ];
  for (const name of [...names, 'order', 'range', 'limit', 'maybeSingle']) {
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
  return { friends: TestBed.inject(Friends), trades: TestBed.inject(Trades), calls };
}

describe('Friends', () => {
  it('reads every relation from the signed-in reader’s side', async () => {
    const { friends, calls } = setup({
      data: [
        { requester_id: 'me', addressee_id: 'a', status: 'pending' },
        { requester_id: 'b', addressee_id: 'me', status: 'pending' },
        { requester_id: 'c', addressee_id: 'me', status: 'accepted' },
      ],
    });
    const relations = await friends.relationsFor(['a', 'b', 'c', 'd', 'me']);
    expect([...relations]).toEqual([
      ['a', 'sent'],
      ['b', 'incoming'],
      ['c', 'friend'],
    ]);
    expect(calls).toContainEqual(['or', ['requester_id.in.(a,b,c,d),addressee_id.in.(a,b,c,d)']]);
  });

  it('sends a request only in the signed-in reader’s own name', async () => {
    const { friends, calls } = setup({ error: null });
    expect(await friends.request('a')).toBe(true);
    expect(calls).toContainEqual(['insert', [{ requester_id: 'me', addressee_id: 'a' }]]);
    expect(await friends.request('me')).toBe(false);
  });

  it('tells a page that the reader sent too many requests', async () => {
    const refusal = { code: 'PT429', details: '600' };
    const { friends, trades } = setup({ error: refusal });
    await expect(friends.request('a')).rejects.toBe(refusal);
    await expect(trades.request({ ownerId: 'o', bookId: 'b', gift: true })).rejects.toBe(refusal);
    await expect(trades.offer('r', 'b', { gift: true })).rejects.toBe(refusal);
  });

  it('accepts only a request addressed to the signed-in reader', async () => {
    const { friends, calls } = setup({ error: null, count: 1 });
    expect(await friends.accept('a')).toBe(true);
    expect(calls).toContainEqual(['eq', ['requester_id', 'a']]);
    expect(calls).toContainEqual(['eq', ['addressee_id', 'me']]);
  });

  it('removes the pair’s row in either direction', async () => {
    const { friends, calls } = setup({ error: null, count: 1 });
    expect(await friends.remove('a')).toBe(true);
    expect(calls).toContainEqual([
      'or',
      ['and(requester_id.eq.me,addressee_id.eq.a),and(requester_id.eq.a,addressee_id.eq.me)'],
    ]);
  });

  it('lists friends by name and requests newest first', async () => {
    let { friends, calls } = setup({ data: [], error: null });
    await friends.list('friend', { offset: 0, limit: 20 });
    expect(calls).toContainEqual(['eq', ['relation', 'friend']]);
    expect(calls).toContainEqual(['order', ['display_name', { ascending: true }]]);
    TestBed.resetTestingModule();
    ({ friends, calls } = setup({ data: [], error: null }));
    await friends.list('incoming', { offset: 20, limit: 20 });
    expect(calls).toContainEqual(['order', ['since', { ascending: false }]]);
    expect(calls).toContainEqual(['range', [20, 40]]);
  });

  it('does nothing for guests', async () => {
    const { friends, calls } = setup({ error: null, count: 1 }, null);
    expect(await friends.request('a')).toBe(false);
    expect(await friends.remove('a')).toBe(false);
    expect((await friends.relationsFor(['a'])).size).toBe(0);
    expect(await friends.incomingCount()).toBe(0);
    expect(calls).toEqual([]);
  });
});

describe('Trades', () => {
  it('asks in the signed-in reader’s own name, with a book or for a gift, without blank notes', async () => {
    const { trades, calls } = setup({ error: null });
    expect(await trades.request({ ownerId: 'o', bookId: 'b', gift: true, note: '  ' })).toBe(true);
    expect(calls).toContainEqual([
      'insert',
      [
        {
          requester_id: 'me',
          owner_id: 'o',
          book_id: 'b',
          offered_book_id: null,
          gift: true,
          note: null,
        },
      ],
    ]);
    expect(await trades.request({ ownerId: 'o', bookId: 'b', offeredBookId: 'x' })).toBe(true);
    expect(calls).toContainEqual([
      'insert',
      [
        {
          requester_id: 'me',
          owner_id: 'o',
          book_id: 'b',
          offered_book_id: 'x',
          gift: false,
          note: null,
        },
      ],
    ]);
    // nothing in return and no gift is no request
    expect(await trades.request({ ownerId: 'o', bookId: 'b', offeredBookId: '' })).toBe(false);
    expect(await trades.request({ ownerId: 'me', bookId: 'b', gift: true })).toBe(false);
  });

  it('offers the owner’s own copy to a reader who wants it, as a gift or for a book', async () => {
    const { trades, calls } = setup({ error: null });
    expect(await trades.offer('r', 'b', { gift: true, note: ' Tvoja je ' })).toBe(true);
    expect(calls).toContainEqual([
      'insert',
      [
        {
          requester_id: 'r',
          owner_id: 'me',
          book_id: 'b',
          initiator: 'owner',
          offered_book_id: null,
          gift: true,
          note: 'Tvoja je',
        },
      ],
    ]);
    expect(await trades.offer('r', 'b', { offeredBookId: 'x' })).toBe(true);
    expect(calls).toContainEqual([
      'insert',
      [
        {
          requester_id: 'r',
          owner_id: 'me',
          book_id: 'b',
          initiator: 'owner',
          offered_book_id: 'x',
          gift: false,
          note: null,
        },
      ],
    ]);
    expect(await trades.offer('me', 'b')).toBe(false);
  });

  it('answers an owner’s offer with a book, once, while it is open', async () => {
    const { trades, calls } = setup({ error: null, count: 1 });
    expect(await trades.answer('t1', 'x')).toBe(true);
    expect(calls).toContainEqual(['update', [{ offered_book_id: 'x' }, { count: 'exact' }]]);
    expect(calls).toContainEqual(['eq', ['status', 'pending']]);
    expect(calls).toContainEqual(['is', ['offered_book_id', null]]);
  });

  it('ends an accepted trade that did not happen, with the reader’s words only for "other"', async () => {
    let { trades, calls } = setup({ error: null, count: 1 });
    expect(await trades.fail('t1', 'no_show', 'ignored')).toBe(true);
    expect(calls).toContainEqual([
      'update',
      [{ status: 'failed', failed_reason: 'no_show', failed_note: null }, { count: 'exact' }],
    ]);
    expect(calls).toContainEqual(['eq', ['status', 'accepted']]);
    TestBed.resetTestingModule();
    ({ trades, calls } = setup({ error: null, count: 1 }));
    await trades.fail('t1', 'other', '  Nije došao.  ');
    expect(calls).toContainEqual([
      'update',
      [
        { status: 'failed', failed_reason: 'other', failed_note: 'Nije došao.' },
        { count: 'exact' },
      ],
    ]);
  });

  it('answers and cancels only while pending (RLS decides the side)', async () => {
    let { trades, calls } = setup({ error: null, count: 1 });
    expect(await trades.respond('t1', 'accepted')).toBe(true);
    expect(calls).toContainEqual(['update', [{ status: 'accepted' }, { count: 'exact' }]]);
    expect(calls).toContainEqual(['eq', ['id', 't1']]);
    expect(calls).toContainEqual(['eq', ['status', 'pending']]);
    TestBed.resetTestingModule();
    ({ trades, calls } = setup({ error: null, count: 0 }));
    expect(await trades.cancel('t1')).toBe(false);
    expect(calls).toContainEqual(['update', [{ status: 'cancelled' }, { count: 'exact' }]]);
  });

  it('confirms a finished trade through complete_trade()', async () => {
    const { trades, calls } = setup({ data: 'completed', error: null });
    expect(await trades.complete('t1')).toBe('completed');
    expect(calls).toContainEqual(['rpc', ['complete_trade', { trade: 't1' }]]);
    TestBed.resetTestingModule();
    const failing = setup({ data: null, error: { code: '22023' } }).trades;
    expect(await failing.complete('t1')).toBeNull();
  });

  it('counts what waits for the reader: answers to give and chosen books to confirm', async () => {
    const { trades, calls } = setup({
      data: [
        { owner_id: 'me', initiator: 'requester' },
        { owner_id: 'o', initiator: 'owner' },
        { owner_id: 'me', initiator: 'owner' },
      ],
      error: null,
    });
    expect(await trades.waiting()).toEqual({ received: 2, sent: 1 });
    expect(calls).toContainEqual([
      'or',
      [
        'and(initiator.eq.requester,owner_id.eq.me),' +
          'and(initiator.eq.owner,requester_id.eq.me,answered_at.is.null),' +
          'and(initiator.eq.owner,owner_id.eq.me,answered_at.not.is.null)',
      ],
    ]);
  });

  it('sorts open requests into asked (the reader receives) and offered (the reader gives)', async () => {
    const { trades } = setup({
      data: [
        { owner_id: 'o', requester_id: 'me', book_id: 'b1', initiator: 'requester' },
        { owner_id: 'o2', requester_id: 'me', book_id: 'b2', initiator: 'owner' },
        { owner_id: 'me', requester_id: 'r', book_id: 'b3', initiator: 'owner' },
      ],
      error: null,
    });
    const open = await trades.open();
    expect(open.asked.get(pairKey('o', 'b1'))).toBe('requester');
    expect(open.asked.get(pairKey('o2', 'b2'))).toBe('owner');
    expect(open.offered.get(pairKey('r', 'b3'))).toBe('owner');
    expect(open.offered.size).toBe(1);
  });

  it('turns trade_cards rows into cards', async () => {
    const row = {
      id: 't1',
      status: 'accepted',
      direction: 'sent',
      my_role: 'requester',
      initiator: 'requester',
      my_done: false,
      other_done: true,
      note: null,
      created_at: '2026-12-01',
      book_id: 'b1',
      book_slug: 'dune',
      book_title: 'Dina',
      book_authors: ['Frank Herbert'],
      book_cover_url: null,
      offered_book_id: null,
      offered_slug: null,
      offered_title: null,
      offered_authors: null,
      offered_cover_url: null,
      other_id: 'o',
      other_username: 'ana',
      other_display_name: 'Ana',
      other_city: null,
      other_avatar_url: null,
      other_contact: '@ana',
      gift: false,
      answered: false,
      failed_by_me: null,
      failed_reason: null,
      failed_note: null,
    };
    const { trades, calls } = setup({ data: [row], error: null });
    const page = await trades.list('sent', { offset: 0, limit: 20 });
    expect(calls).toContainEqual(['eq', ['direction', 'sent']]);
    expect(page.rows[0]).toMatchObject({
      book: { slug: 'dune', title: 'Dina' },
      offered: null,
      other: { username: 'ana' },
      contact: '@ana',
      role: 'requester',
      initiator: 'requester',
      myDone: false,
      otherDone: true,
      gift: false,
      answered: false,
      failure: null,
    });
  });

  it('says why a trade did not happen, and who said so', async () => {
    const row = {
      id: 't2',
      status: 'failed',
      direction: 'received',
      my_role: 'owner',
      initiator: 'owner',
      my_done: true,
      other_done: false,
      note: null,
      created_at: '2026-12-01',
      book_id: 'b1',
      book_slug: 'dune',
      book_title: 'Dina',
      book_authors: null,
      book_cover_url: null,
      offered_book_id: null,
      offered_slug: null,
      offered_title: null,
      offered_authors: null,
      offered_cover_url: null,
      other_id: 'o',
      other_username: 'ana',
      other_display_name: 'Ana',
      other_city: null,
      other_avatar_url: null,
      other_contact: null,
      gift: true,
      answered: false,
      failed_by_me: false,
      failed_reason: 'other',
      failed_note: 'Knjiga je ostala kod brata.',
    };
    const { trades } = setup({ data: [row], error: null });
    const [card] = (await trades.list('received', { offset: 0, limit: 20 })).rows;
    expect(card?.gift).toBe(true);
    expect(card?.failure).toEqual({
      byMe: false,
      reason: 'other',
      note: 'Knjiga je ostala kod brata.',
    });
  });

  it('saves a contact, and deletes it when it is emptied', async () => {
    let { trades, calls } = setup({ error: null });
    expect(await trades.saveContact('  @me  ')).toBe(true);
    expect(calls).toContainEqual(['upsert', [{ user_id: 'me', contact: '@me' }]]);
    TestBed.resetTestingModule();
    ({ trades, calls } = setup({ error: null }));
    await trades.saveContact('   ');
    expect(calls.map(([name]) => name)).toContain('delete');
  });

  it('does nothing for guests', async () => {
    const { trades, calls } = setup({ error: null, count: 1 }, null);
    expect(await trades.request({ ownerId: 'o', bookId: 'b' })).toBe(false);
    expect(await trades.respond('t1', 'declined')).toBe(false);
    expect(await trades.offer('r', 'b')).toBe(false);
    expect(await trades.answer('t1', 'x')).toBe(false);
    expect(await trades.fail('t1', 'quit')).toBe(false);
    expect(await trades.waiting()).toEqual({ received: 0, sent: 0 });
    expect(await trades.complete('t1')).toBeNull();
    expect((await trades.open()).asked.size).toBe(0);
    expect(await trades.contact()).toBe('');
    expect(calls).toEqual([]);
  });
});
