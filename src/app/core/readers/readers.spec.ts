import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Readers } from './readers';

/** Records the PostgREST calls and answers every awaited query with `result`. */
function fakeDb(result: unknown) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  for (const name of ['from', 'rpc', 'select', 'eq', 'neq', 'ilike', 'or', 'order', 'range']) {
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
  return { readers: TestBed.inject(Readers), calls };
}

const reader = (id: string) => ({
  id,
  username: id,
  display_name: id.toUpperCase(),
  city: null,
  avatar_url: null,
  book_count: 2,
});

describe('Readers', () => {
  it('matches every word of a query, without accents, and pages with one extra row', async () => {
    const { readers, calls } = setup({ data: [reader('a'), reader('b')], count: 2 });
    const page = await readers.list({ query: 'Niš  Marković' }, { offset: 0, limit: 1 });
    expect(page).toEqual({ rows: [reader('a')], hasMore: true, total: 2 });
    expect(calls).toContainEqual(['ilike', ['search_text', '%nis%']]);
    expect(calls).toContainEqual(['ilike', ['search_text', '%markovic%']]);
    expect(calls).toContainEqual(['range', [0, 1]]);
    expect(calls.map(([name]) => name)).not.toContain('neq');
  });

  it('finds a name with "đ" typed as "dj"', async () => {
    const { readers, calls } = setup({ data: [], count: 0 });
    await readers.list({ query: 'djordje' }, { offset: 0, limit: 20 });
    expect(calls).toContainEqual(['or', ['search_text.ilike.%djordje%,search_text.ilike.%dorde%']]);
  });

  it('filters by city and leaves the signed-in reader out when asked', async () => {
    const { readers, calls } = setup({ data: [], count: 0 });
    await readers.list({ city: ' Novi Sad ', excludeMe: true }, { offset: 20, limit: 20 });
    expect(calls).toContainEqual(['eq', ['city_key', 'novi sad']]);
    expect(calls).toContainEqual(['neq', ['id', 'me']]);
    expect(calls).toContainEqual(['range', [20, 40]]);
  });

  it('finds nobody for a query without letters or digits', async () => {
    const { readers, calls } = setup({ data: [reader('a')], count: 1 });
    expect((await readers.list({ query: '%%' }, { offset: 0, limit: 5 })).rows).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('asks for similar readers only for a signed-in reader', async () => {
    const guest = setup({ data: [] }, null);
    expect((await guest.readers.similar({ offset: 0, limit: 5 })).rows).toEqual([]);
    expect(guest.calls).toEqual([]);

    TestBed.resetTestingModule();
    const { readers, calls } = setup({ data: [] });
    await readers.similar({ offset: 0, limit: 5 });
    expect(calls[0]).toEqual(['rpc', ['similar_readers']]);
    expect(calls).toContainEqual(['order', ['match', { ascending: false }]]);
  });

  it('puts every reader in a list with the books from their shelf', async () => {
    const { readers, calls } = setup(null);
    const answers = [
      { data: [reader('a'), reader('b')], count: 2 },
      { data: [{ reader_id: 'b', id: 'x' }] },
    ];
    vi.spyOn(readers['supabase'].db as unknown as { then: unknown }, 'then', 'get').mockReturnValue(
      (resolve: (value: unknown) => void) => resolve(answers.shift()),
    );
    const page = await readers.listShelves({}, { offset: 0, limit: 5 });
    expect(page.rows.map(({ id, books }) => [id, books.map((book) => book.id)])).toEqual([
      ['a', []],
      ['b', ['x']],
    ]);
    expect(calls).toContainEqual(['rpc', ['shelf_previews', { readers: ['a', 'b'], size: 30 }]]);
  });

  it('compares shelves only for a signed-in reader, and asks for nobody when there is nobody', async () => {
    const guest = setup({ data: [] }, null);
    expect((await guest.readers.sharedShelves(['a'])).get('a')).toEqual([]);
    TestBed.resetTestingModule();
    const { readers, calls } = setup({ data: [{ reader_id: 'a', id: 'x', shared: true }] });
    expect((await readers.sharedShelves([])).size).toBe(0);
    expect([...guest.calls, ...calls]).toEqual([]);

    const shelves = await readers.sharedShelves(['a', 'b']);
    expect(shelves.get('a')?.map((book) => book.shared)).toEqual([true]);
    expect(shelves.get('b')).toEqual([]);
  });

  it('lists recommendations best first for a signed-in reader only', async () => {
    const book = {
      id: 'b',
      slug: 'b',
      title: 'B',
      authors: [],
      cover_url: null,
      score: 4,
      recommender_count: 2,
    };
    const { readers, calls } = setup({ data: [book] });
    expect((await readers.recommended({ offset: 0, limit: 20 })).rows).toEqual([book]);
    expect(calls).toContainEqual(['rpc', ['recommended_books']]);
    expect(calls).toContainEqual(['order', ['score', { ascending: false }]]);
    TestBed.resetTestingModule();
    const guest = setup({ data: [book] }, null);
    expect((await guest.readers.recommended({ offset: 0, limit: 20 })).rows).toEqual([]);
    expect(guest.calls).toEqual([]);
  });
});
