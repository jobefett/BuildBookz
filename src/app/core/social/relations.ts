import { inject, resource, signal } from '@angular/core';

import { Auth } from '../auth/auth';
import { onReturn } from '../layout/kept-pages';
import { Friends, type Relation } from './friends';

/** The signed-in reader's relation to the readers of a growing list. */
export interface RelationLookup {
  /**
   * The relation to one reader: undefined while unknown (still loading), always 'none' for
   * guests (their button leads to sign-in).
   */
  of(readerId: string): Relation | undefined;
  /** Remembers a relation changed by an action on the page. */
  set(readerId: string, relation: Relation): void;
}

/**
 * Looks up relations for the readers a paged list shows. Only readers not known yet are
 * asked for, so "Show more" sends one small request for the new page. A resource, so the
 * server renders the buttons with the right state. Must be created in an injection context.
 */
export function relationLookup(readerIds: () => string[]): RelationLookup {
  const friends = inject(Friends);
  const auth = inject(Auth);
  const known = new Map<string, Relation>();
  const version = signal(0);
  let knownFor: string | null = null;

  const lookup = resource({
    params: () => {
      const user = auth.user()?.id;
      const ids = readerIds();
      return user && ids.length ? { user, ids } : undefined;
    },
    loader: async ({ params }) => {
      if (knownFor !== params.user) {
        known.clear();
        knownFor = params.user;
      }
      const missing = params.ids.filter((id) => !known.has(id));
      if (missing.length) {
        const found = await friends.relationsFor(missing);
        for (const id of missing) known.set(id, found.get(id) ?? 'none');
        version.update((value) => value + 1);
      }
      return true;
    },
  });

  // back on a kept page: the relation may have changed on the reader's profile
  onReturn(async () => {
    const user = auth.user()?.id;
    const ids = [...known.keys()];
    if (!user || user !== knownFor || !ids.length) return;
    const found = await friends.relationsFor(ids).catch(() => null);
    if (!found || user !== knownFor) return;
    for (const id of ids) known.set(id, found.get(id) ?? 'none');
    version.update((value) => value + 1);
  });

  return {
    of: (readerId) => {
      version();
      lookup.status();
      if (!auth.user()) return 'none';
      return knownFor === auth.user()?.id ? known.get(readerId) : undefined;
    },
    set: (readerId, relation) => {
      known.set(readerId, relation);
      version.update((value) => value + 1);
    },
  };
}
