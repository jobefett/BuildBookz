import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Shelf, type ShelfGroup } from './shelf';
import { shelfGenreFilter } from './shelf-genres';

describe('shelfGenreFilter', () => {
  function setup() {
    const genres = {
      owned: [
        { genre: 'science_fiction', book_count: 12 },
        { genre: 'classics', book_count: 5 },
      ],
      read: [{ genre: 'classics', book_count: 16 }],
      wish: [],
      trade: [],
    };
    TestBed.configureTestingModule({
      providers: [{ provide: Shelf, useValue: { genres: async () => genres } }],
    });
    const group = signal<ShelfGroup>('owned');
    const total = signal<number | undefined>(16);
    const chosen = signal<string | undefined>(undefined);
    const filter = TestBed.runInInjectionContext(() =>
      shelfGenreFilter({ reader: () => 'me', group, total, chosen }),
    );
    return { filter, group, total, chosen };
  }

  it('offers the genres of a part of the shelf with more than 15 books', async () => {
    const { filter, total } = setup();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(filter.genres().map((item) => item.genre)).toEqual(['science_fiction', 'classics']);
    });
    total.set(15);
    expect(filter.genres()).toEqual([]);
  });

  it('needs at least two genres to choose from', async () => {
    const { filter, group } = setup();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(filter.genres()).toHaveLength(2);
    });
    group.set('read');
    expect(filter.genres()).toEqual([]);
  });

  it('waits for the genres before a chosen one counts, and ignores one the part lacks', async () => {
    const { filter, chosen } = setup();
    expect(filter.ready()).toBe(true);
    chosen.set('classics');
    expect(filter.ready()).toBe(false);
    expect(filter.active()).toBeNull();
    await vi.waitFor(() => {
      TestBed.tick();
      expect(filter.ready()).toBe(true);
    });
    expect(filter.active()).toBe('classics');
    chosen.set('horror');
    expect(filter.active()).toBeNull();
  });
});
