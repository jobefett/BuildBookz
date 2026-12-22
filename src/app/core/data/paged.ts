import { type Signal, computed, inject, linkedSignal, resource, signal } from '@angular/core';

import { onReturn } from '../layout/kept-pages';
import { AppSettled } from './settled';

/** One page of a list: its rows, whether another page follows, and the full count if known. */
export interface Page<T> {
  rows: T[];
  hasMore: boolean;
  total: number | null;
}

export interface PageRequest {
  offset: number;
  limit: number;
}

/**
 * Turns rows fetched with `.range(offset, offset + limit)` (one row more than a page) into a
 * page: the extra row only says that another page exists.
 */
export function toPage<T>(
  rows: T[] | null | undefined,
  limit: number,
  total?: number | null,
): Page<T> {
  const list = rows ?? [];
  return { rows: list.slice(0, limit), hasMore: list.length > limit, total: total ?? null };
}

/** The inclusive `.range()` bounds for a page plus the one extra row. */
export function rangeOf(page: PageRequest): [number, number] {
  return [page.offset, page.offset + page.limit];
}

/** A list that grows page by page ("Show more"). */
export interface PagedList<T> {
  /** Every row loaded so far for the current parameters. */
  readonly items: Signal<T[]>;
  readonly hasMore: Signal<boolean>;
  /** The full count when the loader reports one, otherwise null. */
  readonly total: Signal<number | null>;
  /** True once the first page for the current parameters has arrived. */
  readonly ready: Signal<boolean>;
  readonly loading: Signal<boolean>;
  /** True while a further page ("Show more") loads, not the first one. */
  readonly loadingMore: Signal<boolean>;
  /**
   * True while the first page loads and no rows are on screen: the moment for a skeleton.
   * Never during hydration (see AppSettled), when the server's rows are still shown.
   */
  readonly pending: Signal<boolean>;
  /**
   * True while the rows on screen still belong to the previous parameters. A fast list fades
   * them; a slow one should not show the answer to another question.
   */
  readonly stale: Signal<boolean>;
  /** True when the last page failed; `retry()` asks for it again. */
  readonly failed: Signal<boolean>;
  more(): void;
  retry(): void;
  /** Starts over from the first page (after a change to the data). */
  reload(): void;
  /** Asks for everything that is shown once more; the rows stay until the new ones arrive. */
  refresh(): Promise<void>;
}

interface Loaded<T> {
  /** The parameters it was asked with. */
  params: unknown;
  offset: number;
  page: Page<T>;
}

interface State<T> {
  items: T[];
  hasMore: boolean;
  total: number | null;
  ready: boolean;
  last: Loaded<T> | null;
}

const EMPTY: State<never> = { items: [], hasMore: false, total: null, ready: false, last: null };

/**
 * A paged list as signals; must be created in an injection context. `params` returning
 * undefined means "nothing to list" (e.g. an empty query). New parameters start over from the first page; the rows already shown stay on
 * screen until it arrives. Every page is its own request, so the server renders the first
 * page and the browser fetches the rest. When the reader comes back to a page that was kept,
 * the list refreshes itself, unless `refreshes` is false (a slow outside source).
 */
export function pagedResource<P, T>(options: {
  params: () => P | undefined;
  pageSize: number;
  load: (params: P, page: PageRequest) => Promise<Page<T>>;
  refreshes?: boolean;
}): PagedList<T> {
  const { pageSize } = options;
  const settled = inject(AppSettled).settled;
  const key = computed(options.params, { equal: sameJson });
  const offset = linkedSignal({ source: key, computation: () => 0 });
  const generation = signal(0);

  const page = resource({
    params: () => {
      const params = key();
      return params === undefined
        ? undefined
        : { params, offset: offset(), generation: generation() };
    },
    loader: async ({ params: request }): Promise<Loaded<T>> => ({
      params: request.params,
      offset: request.offset,
      page: await options.load(request.params, { offset: request.offset, limit: pageSize }),
    }),
  });

  const state = linkedSignal<
    { active: boolean; firstFailed: boolean; loaded: Loaded<T> | undefined },
    State<T>
  >({
    source: () => ({
      active: key() !== undefined,
      // a failed first page must not leave the rows of the previous parameters on screen
      firstFailed: page.status() === 'error' && offset() === 0,
      loaded: page.hasValue() ? page.value() : undefined,
    }),
    computation: ({ active, firstFailed, loaded }, previous) => {
      const before: State<T> = previous?.value ?? EMPTY;
      if (!active || firstFailed) return EMPTY;
      if (!loaded || loaded === before.last) return before;
      const items = loaded.offset === 0 ? loaded.page.rows : [...before.items, ...loaded.page.rows];
      return {
        items,
        hasMore: loaded.page.hasMore,
        total: loaded.offset === 0 ? loaded.page.total : before.total,
        ready: true,
        last: loaded,
      };
    },
  });

  const loading = computed(() => page.isLoading());
  const failed = computed(() => page.status() === 'error');

  const refresh = async (): Promise<void> => {
    const params = key();
    const shown = state();
    if (params === undefined || !shown.ready || loading()) return;
    const all = { offset: 0, limit: offset() + pageSize };
    const fresh = await options.load(params, all).catch(() => null);
    // the reader may have chosen something else meanwhile
    if (!fresh || state() !== shown) return;
    state.set({ ...shown, items: fresh.rows, hasMore: fresh.hasMore, total: fresh.total });
  };
  if (options.refreshes !== false) onReturn(() => void refresh());

  return {
    items: computed(() => state().items),
    hasMore: computed(() => state().hasMore),
    total: computed(() => state().total),
    ready: computed(() => state().ready),
    loading,
    loadingMore: computed(() => loading() && offset() > 0),
    pending: computed(() => settled() && loading() && offset() === 0 && state().items.length === 0),
    stale: computed(() => {
      const { last } = state();
      return !!last && !sameJson(last.params, key());
    }),
    failed,
    more: () => {
      if (!state().hasMore || loading() || failed()) return;
      offset.update((value) => value + pageSize);
    },
    retry: () => page.reload(),
    reload: () => {
      offset.set(0);
      generation.update((value) => value + 1);
    },
    refresh,
  };
}

function sameJson(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}
