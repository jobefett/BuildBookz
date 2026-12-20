import { signal } from '@angular/core';

import { firstShown } from './page-head';

describe('firstShown', () => {
  const books = (...ids: string[]) =>
    ids.map((id) => ({ id, title: id, authors: [], cover_url: null }));

  it('keeps the first books while the list is filtered', () => {
    const list = signal(books());
    const wall = firstShown(list);
    expect(wall()).toEqual([]);
    list.set(books('a', 'b'));
    expect(wall().map((book) => book.id)).toEqual(['a', 'b']);
    list.set(books('b'));
    expect(wall().map((book) => book.id)).toEqual(['a', 'b']);
  });

  it('starts over for another reader', () => {
    const list = signal(books('a'));
    const reader = signal('ana');
    const wall = firstShown(list, reader);
    expect(wall()[0].id).toBe('a');
    reader.set('marko');
    list.set(books('m'));
    expect(wall()[0].id).toBe('m');
  });

  it('takes no more than a wall needs', () => {
    const wall = firstShown(() => books(...Array.from({ length: 48 }, (_, i) => `b${i}`)));
    expect(wall()).toHaveLength(24);
  });
});
