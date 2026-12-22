import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Shelf } from './shelf';

/** Records the PostgREST calls the shelf makes; each request gets the next result (or the last). */
function fakeDb(results: unknown[]) {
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
    'rpc',
  ]) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return builder;
    };
  }
  builder['then'] = (resolve: (value: unknown) => void) =>
    resolve(results.length > 1 ? results.shift() : results[0]);
  return { db: builder, calls };
}

const setup = (...results: unknown[]) => setupFor('u1', ...results);

function setupFor(userId: string | null, ...results: unknown[]) {
  const { db, calls } = fakeDb(results);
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

const row = {
  status: 'owned',
  available_for_trade: false,
  condition: null,
  edition_chosen: false,
};
const TAKEN = { error: { code: '23505' }, data: null };

describe('Shelf', () => {
  it('puts an edition on the signed-in reader’s own shelf, chosen or left for later', async () => {
    const { shelf, calls } = setup({ error: null });
    expect(await shelf.put('b1', 'owned')).toBe('owned');
    expect(await shelf.put('b2', 'owned', true)).toBe('owned');
    const own = { user_id: 'u1', status: 'owned' };
    expect(calls.filter(([name]) => name === 'insert')).toEqual([
      ['insert', [{ ...own, book_id: 'b1', edition_chosen: false }]],
      ['insert', [{ ...own, book_id: 'b2', edition_chosen: true }]],
    ]);
  });

  it('turns the wish for this very edition into a copy', async () => {
    const { shelf, calls } = setup(TAKEN, { error: null });
    expect(await shelf.put('b1', 'owned', true)).toBe('owned');
    expect(calls).toContainEqual(['update', [{ status: 'owned', edition_chosen: true }]]);
    expect(calls).toContainEqual(['eq', ['user_id', 'u1']]);
  });

  it('does not wish for a book the reader has in another edition', async () => {
    const { shelf, calls } = setup(TAKEN, { data: [{ book_id: 'b1', status: 'owned' }] });
    expect(await shelf.put('b1', 'wishlist')).toBe('owned');
    expect(calls.map(([name]) => name)).not.toContain('update');
  });

  it('says why a copy could not become another edition', async () => {
    const { shelf, calls } = setup({ error: null }, TAKEN, { error: { code: '42501' } });
    expect(await shelf.changeEdition('b1', 'b2')).toBe('changed');
    expect(calls).toEqual([['rpc', ['change_edition', { from_book: 'b1', to_book: 'b2' }]]]);
    expect(await shelf.changeEdition('b1', 'b2')).toBe('owned');
    expect(await shelf.changeEdition('b1', 'b2')).toBe('failed');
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
    expect(calls).toEqual([['rpc', ['shelf_statuses', { books: ['b1', 'b2', 'b3'] }]]]);
  });

  it('does nothing for guests', async () => {
    const { shelf, calls } = setupFor(null, { data: row, error: null });
    expect(await shelf.put('b1', 'owned')).toBeNull();
    expect(await shelf.changeEdition('b1', 'b2')).toBe('failed');
    expect(await shelf.copies('s1')).toEqual([]);
    expect(await shelf.entry('b1')).toBeNull();
    expect((await shelf.statusAmong(['b1'])).size).toBe(0);
    expect(calls).toEqual([]);
  });
});
