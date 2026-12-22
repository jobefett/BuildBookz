import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Reviews, reviewText } from './reviews';

/** Records the PostgREST calls and answers each awaited query with the next result. */
function fakeDb(results: unknown[]) {
  const calls: [string, unknown[]][] = [];
  const builder: Record<string, unknown> = {};
  for (const name of ['from', 'insert', 'update', 'delete', 'select', 'eq', 'single']) {
    builder[name] = (...args: unknown[]) => {
      calls.push([name, args]);
      return builder;
    };
  }
  builder['maybeSingle'] = () => {
    calls.push(['maybeSingle', []]);
    return builder;
  };
  builder['then'] = (resolve: (value: unknown) => void) => resolve(results.shift());
  return { db: builder, calls };
}

function setup(results: unknown[], userId: string | null = 'u1') {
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
  return { reviews: TestBed.inject(Reviews), calls };
}

/** A review belongs to the book; it remembers the edition it was written on. */
const BOOK = { id: 'b1', story_id: 's1' };

const names = (calls: [string, unknown[]][]) => calls.map(([name]) => name);

describe('Reviews', () => {
  it('changes only the rating of an existing review when the stars are clicked', async () => {
    const saved = { rating: 4, body: 'Divna.' };
    const { reviews, calls } = setup([{ data: saved, error: null }]);
    expect(await reviews.save(BOOK, { rating: 4 })).toEqual(saved);
    expect(calls).toContainEqual(['update', [{ rating: 4 }]]);
    expect(calls).toContainEqual(['eq', ['user_id', 'u1']]);
    expect(calls).toContainEqual(['eq', ['story_id', 's1']]);
    expect(names(calls)).not.toContain('insert');
  });

  it('writes a new review when the reader has none, with blank text stored as none', async () => {
    const saved = { rating: 5, body: null };
    const { reviews, calls } = setup([
      { data: null, error: null },
      { data: saved, error: null },
    ]);
    expect(await reviews.save(BOOK, { rating: 5, body: '   ' })).toEqual(saved);
    expect(calls).toContainEqual(['update', [{ rating: 5, body: null }]]);
    expect(calls).toContainEqual([
      'insert',
      [{ user_id: 'u1', book_id: 'b1', rating: 5, body: null }],
    ]);
  });

  it('changes the review another tab wrote in between', async () => {
    const saved = { rating: 3, body: null };
    const { reviews, calls } = setup([
      { data: null, error: null },
      { data: null, error: { code: '23505' } },
      { data: saved, error: null },
    ]);
    expect(await reviews.save(BOOK, { rating: 3 })).toEqual(saved);
    expect(names(calls).filter((name) => name === 'update')).toHaveLength(2);
  });

  it('reports a failed change as null', async () => {
    const { reviews } = setup([{ data: null, error: { code: '42501' } }]);
    expect(await reviews.save(BOOK, { rating: 3 })).toBeNull();
  });

  it('reports a deletion only when one row went away', async () => {
    expect(await setup([{ error: null, count: 1 }]).reviews.remove('s1')).toBe(true);
    TestBed.resetTestingModule();
    expect(await setup([{ error: null, count: 0 }]).reviews.remove('s1')).toBe(false);
  });

  it('does nothing for guests', async () => {
    const { reviews, calls } = setup([], null);
    expect(await reviews.save(BOOK, { rating: 5 })).toBeNull();
    expect(await reviews.mine('s1')).toBeNull();
    expect(await reviews.remove('s1')).toBe(false);
    expect(calls).toEqual([]);
  });

  it('trims review text and turns blank text into none', () => {
    expect(reviewText('  Divna.\n')).toBe('Divna.');
    expect(reviewText(' \n\t')).toBeNull();
    expect(reviewText(null)).toBeNull();
  });
});
