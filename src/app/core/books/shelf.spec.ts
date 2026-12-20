import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Shelf } from './shelf';

/** Records the PostgREST calls the shelf makes and answers with `result`. */
function fakeDb(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  for (const name of [
    'from',
    'insert',
    'update',
    'delete',
    'select',
    'eq',
    'in',
    'single',
    'maybeSingle',
  ]) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return builder;
    };
  }
  builder['then'] = (resolve: (value: unknown) => void) => resolve(result);
  return { db: builder, calls };
}

function setup(result: unknown, userId: string | null = 'u1') {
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
  return { shelf: TestBed.inject(Shelf), calls };
}

const row = { status: 'owned', read: false, available_for_trade: false, condition: null };

describe('Shelf', () => {
  it('adds a book to the signed-in reader’s own shelf', async () => {
    const { shelf, calls } = setup({ data: row, error: null });
    expect(await shelf.add('b1', 'owned')).toEqual(row);
    expect(calls).toContainEqual(['insert', [{ user_id: 'u1', book_id: 'b1', status: 'owned' }]]);
  });

  it('takes a book off the trade list when it moves to the wishlist', async () => {
    const { shelf, calls } = setup({ data: { ...row, status: 'wishlist' }, error: null });
    await shelf.update('b1', { status: 'wishlist' });
    expect(calls).toContainEqual(['update', [{ status: 'wishlist', available_for_trade: false }]]);
    expect(calls).toContainEqual(['eq', ['user_id', 'u1']]);
  });

  it('offers a copy together with its condition, and knows only the three there are', async () => {
    const offered = { ...row, available_for_trade: true, condition: 'used' };
    const { shelf, calls } = setup({ data: offered, error: null });
    const change = { available_for_trade: true, condition: 'used' } as const;
    expect(await shelf.update('b1', change)).toEqual(offered);
    expect(calls).toContainEqual(['update', [change]]);
    TestBed.resetTestingModule();
    const { shelf: other } = setup({ data: { ...row, condition: 'worn' }, error: null });
    expect((await other.entry('b1'))?.condition).toBeNull();
  });

  it('reports a removal only when one row went away', async () => {
    expect(await setup({ error: null, count: 1 }).shelf.remove('b1')).toBe(true);
    TestBed.resetTestingModule();
    expect(await setup({ error: null, count: 0 }).shelf.remove('b1')).toBe(false);
  });

  it('tells the reader’s status of several books in one request', async () => {
    const { shelf, calls } = setup({
      data: [
        { book_id: 'b1', status: 'owned' },
        { book_id: 'b3', status: 'wishlist' },
      ],
      error: null,
    });
    const found = await shelf.statusAmong(['b1', 'b2', 'b3']);
    expect([...found]).toEqual([
      ['b1', 'owned'],
      ['b3', 'wishlist'],
    ]);
    expect(calls).toContainEqual(['in', ['book_id', ['b1', 'b2', 'b3']]]);
    expect(calls.filter(([name]) => name === 'from')).toHaveLength(1);
  });

  it('does nothing for guests', async () => {
    const { shelf, calls } = setup({ data: row, error: null }, null);
    expect(await shelf.add('b1', 'owned')).toBeNull();
    expect(await shelf.entry('b1')).toBeNull();
    expect((await shelf.statusAmong(['b1'])).size).toBe(0);
    expect(calls).toEqual([]);
  });
});
