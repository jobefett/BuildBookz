import { type Signal, computed, inject, resource } from '@angular/core';

import { onReturn } from '../layout/kept-pages';
import type { GenreCount } from './books';
import { Shelf, type ShelfGroup } from './shelf';

/** Parts of a shelf with this many books or fewer are short enough without a genre filter. */
export const LONG_SHELF = 15;

export interface ShelfGenreFilter {
  /** The genres to offer; empty when this part of the shelf needs no filter. */
  readonly genres: Signal<GenreCount[]>;
  /** The chosen genre, or null; a genre this part of the shelf does not have counts as none. */
  readonly active: Signal<string | null>;
  /** False while a chosen genre cannot be checked yet, so no list is loaded for nothing. */
  readonly ready: Signal<boolean>;
  reload(): void;
}

/**
 * The genre filter of one reader's shelf (the library, a profile). The lists are paged, so the
 * database counts the genres. Must be created in an injection context.
 */
export function shelfGenreFilter(options: {
  reader: () => string | undefined;
  group: () => ShelfGroup;
  /** The number of books in the part of the shelf that is open; undefined while unknown. */
  total: () => number | undefined;
  /** `?genre=` from the address. */
  chosen: () => string | undefined;
}): ShelfGenreFilter {
  const shelf = inject(Shelf);
  const counts = resource({
    params: options.reader,
    loader: ({ params }) => shelf.genres(params),
  });
  onReturn(() => counts.reload());
  const known = computed(() => counts.hasValue() || counts.status() === 'error');
  const genres = computed(() => {
    const found = counts.hasValue() ? counts.value()[options.group()] : [];
    return (options.total() ?? 0) > LONG_SHELF && found.length > 1 ? found : [];
  });
  return {
    genres,
    active: computed(() => {
      const chosen = options.chosen();
      return genres().find((item) => item.genre === chosen)?.genre ?? null;
    }),
    ready: computed(() => !options.chosen() || (known() && options.total() !== undefined)),
    reload: () => counts.reload(),
  };
}
