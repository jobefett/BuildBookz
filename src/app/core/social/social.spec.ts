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
  const names = ['from', 'rpc', 'select', 'insert', 'update', 'upsert', 'delete', 'eq', 'or', 'in'];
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
  it('asks in the signed-in reader’s own name, without blank notes', async () => {
    const { trades, calls } = setup({ error: null });
    expect(await trades.request({ ownerId: 'o', bookId: 'b', offeredBookId: '', note: '  ' })).toBe(
      true,
    );
    expect(calls).toContainEqual([
      'insert',
      [{ requester_id: 'me', owner_id: 'o', book_id: 'b', offered_book_id: null, note: null }],
    ]);
    expect(await trades.request({ ownerId: 'me', bookId: 'b' })).toBe(false);
  });

  it('offers the owner’s own copy to a reader who wants it', async () => {
    const { trades, calls } = setup({ error: null });
    expect(await trades.offer('r', 'b', ' Tvoja je ')).toBe(true);
    expect(calls).toContainEqual([
      'insert',
      [{ requester_id: 'r', owner_id: 'me', book_id: 'b', initiator: 'owner', note: 'Tvoja je' }],
    ]);
    expect(await trades.offer('me', 'b')).toBe(false);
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

  it('counts the requests and offers waiting for the reader’s answer', async () => {
    const { trades, calls } = setup({ count: 3, error: null });
    expect(await trades.incomingCount()).toBe(3);
    expect(calls).toContainEqual([
      'or',
      ['and(initiator.eq.requester,owner_id.eq.me),and(initiator.eq.owner,requester_id.eq.me)'],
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
    expect(await trades.complete('t1')).toBeNull();
    expect((await trades.open()).asked.size).toBe(0);
    expect(await trades.contact()).toBe('');
    expect(calls).toEqual([]);
  });
});
