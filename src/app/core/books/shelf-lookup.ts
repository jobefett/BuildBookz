import { inject, resource, signal } from '@angular/core';

import { Auth } from '../auth/auth';
import { onReturn } from '../layout/kept-pages';
import { Shelf, type ShelfStatus } from './shelf';

/** The signed-in reader's shelf status of the books a growing list shows. */
export interface ShelfLookup {
  /**
   * The status of one book: null when it is not on the reader's shelf (always for guests,
   * whose buttons lead to sign-in), undefined while still unknown.
   */
  of(bookId: string): ShelfStatus | null | undefined;
  /**
   * Remembers a status changed by an action on the page, and asks for the others again: the
   * list may show more editions of the same book.
   */
  set(bookId: string, status: ShelfStatus): void;
}

/**
 * Looks up shelf statuses for the books a paged list shows, like relationLookup(): only books
 * not known yet are asked for, so "Show more" sends one small request for the new page.
 * Must be created in an injection context.
 */
export function shelfLookup(bookIds: () => string[]): ShelfLookup {
  const shelf = inject(Shelf);
  const auth = inject(Auth);
  const known = new Map<string, ShelfStatus | null>();
  const version = signal(0);
  let knownFor: string | null = null;

  const lookup = resource({
    params: () => {
      const user = auth.user()?.id;
      const ids = bookIds();
      return user && ids.length ? { user, ids } : undefined;
    },
    loader: async ({ params }) => {
      if (knownFor !== params.user) {
        known.clear();
        knownFor = params.user;
      }
      const missing = params.ids.filter((id) => !known.has(id));
      if (missing.length) {
        const found = await shelf.statusAmong(missing);
        for (const id of missing) known.set(id, found.get(id) ?? null);
        version.update((value) => value + 1);
      }
      return true;
    },
  });

  const refresh = async () => {
    const user = auth.user()?.id;
    const ids = [...known.keys()];
    if (!user || user !== knownFor || !ids.length) return;
    const found = await shelf.statusAmong(ids).catch(() => null);
    if (!found || user !== knownFor) return;
    for (const id of ids) known.set(id, found.get(id) ?? null);
    version.update((value) => value + 1);
  };
  // back on a kept page: the reader may have shelved one of the books meanwhile
  onReturn(refresh);

  return {
    of: (bookId) => {
      version();
      lookup.status();
      if (!auth.user()) return null;
      return knownFor === auth.user()?.id ? known.get(bookId) : undefined;
    },
    set: (bookId, status) => {
      known.set(bookId, status);
      version.update((value) => value + 1);
      if (known.size > 1) void refresh();
    },
  };
}
