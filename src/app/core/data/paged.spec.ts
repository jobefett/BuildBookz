import { ApplicationRef, Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { type Page, type PageRequest, pagedResource, toPage } from './paged';
import { AppSettled } from './settled';

/** A list of numbers 0..size-1 served page by page; every request is recorded. */
function numbers(size: number) {
  const requests: { params: string; page: PageRequest }[] = [];
  let failNext = false;
  const load = async (params: string, page: PageRequest): Promise<Page<string>> => {
    requests.push({ params, page });
    if (failNext) {
      failNext = false;
      throw new Error('offline');
    }
    const all = Array.from({ length: size }, (_, i) => `${params}${i}`);
    return toPage(all.slice(page.offset, page.offset + page.limit + 1), page.limit, size);
  };
  return { load, requests, failOnce: () => (failNext = true) };
}

async function settle(): Promise<void> {
  await TestBed.inject(ApplicationRef).whenStable();
}

function setup(size = 7, pageSize = 3) {
  const params = signal<string | undefined>('a');
  const source = numbers(size);
  const list = runInInjectionContext(TestBed.inject(Injector), () =>
    pagedResource({ params, pageSize, load: source.load }),
  );
  return { params, list, ...source };
}

describe('toPage', () => {
  it('drops the extra row and reports that another page follows', () => {
    expect(toPage([1, 2, 3, 4], 3, 10)).toEqual({ rows: [1, 2, 3], hasMore: true, total: 10 });
    expect(toPage([1, 2], 3)).toEqual({ rows: [1, 2], hasMore: false, total: null });
    expect(toPage(null, 3)).toEqual({ rows: [], hasMore: false, total: null });
  });
});

describe('pagedResource', () => {
  it('is pending (skeleton time) only after the app has settled and while nothing is shown', async () => {
    const { list, params } = setup();
    // the first page of a hydrating page: no skeleton, the server's rows are still on screen
    expect(list.loading()).toBe(true);
    expect(list.pending()).toBe(false);
    await settle();
    expect(TestBed.inject(AppSettled).settled()).toBe(true);
    expect(list.pending()).toBe(false);
    expect(list.items()).toEqual(['a0', 'a1', 'a2']);

    expect(list.stale()).toBe(false);

    // new parameters keep the old rows on screen: still no skeleton, but the list says so
    params.set('b');
    TestBed.tick();
    expect(list.items()).toEqual(['a0', 'a1', 'a2']);
    expect(list.stale()).toBe(true);
    expect(list.loading()).toBe(true);
    expect(list.pending()).toBe(false);
    await settle();
    expect(list.items()).toEqual(['b0', 'b1', 'b2']);

    // nothing listed, then a first page: now the skeleton shows (templates read the rows on
    // every render; the test reads them too, since the list only follows when it is read)
    params.set(undefined);
    await settle();
    expect(list.items()).toEqual([]);
    params.set('c');
    TestBed.tick();
    expect(list.pending()).toBe(true);
    await settle();
    expect(list.pending()).toBe(false);
    expect(list.items()).toEqual(['c0', 'c1', 'c2']);
  });

  it('loads the first page, then appends the next ones until the end', async () => {
    const { list, requests } = setup();
    await settle();
    expect(list.items()).toEqual(['a0', 'a1', 'a2']);
    expect(list.total()).toBe(7);
    expect(list.hasMore()).toBe(true);

    list.more();
    await settle();
    list.more();
    await settle();
    expect(list.items()).toEqual(['a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6']);
    expect(list.hasMore()).toBe(false);
    expect(requests.map((r) => r.page.offset)).toEqual([0, 3, 6]);

    list.more();
    await settle();
    expect(requests).toHaveLength(3);
  });

  it('starts over when the parameters change and empties without parameters', async () => {
    const { list, params } = setup();
    await settle();
    list.more();
    await settle();

    params.set('b');
    await settle();
    expect(list.items()).toEqual(['b0', 'b1', 'b2']);

    params.set(undefined);
    await settle();
    expect(list.items()).toEqual([]);
    expect(list.ready()).toBe(false);
  });

  it('keeps the rows after a failed page and loads it again on retry', async () => {
    const { list, failOnce } = setup();
    await settle();
    failOnce();
    list.more();
    await settle();
    expect(list.failed()).toBe(true);
    expect(list.items()).toEqual(['a0', 'a1', 'a2']);

    list.retry();
    await settle();
    expect(list.failed()).toBe(false);
    expect(list.items()).toHaveLength(6);
  });

  it('shows nothing from the previous parameters when the new first page fails', async () => {
    const { list, params, failOnce } = setup();
    await settle();
    failOnce();
    params.set('b');
    await settle();
    expect(list.failed()).toBe(true);
    expect(list.items()).toEqual([]);
  });

  it('refreshes every row that is shown, without taking any away meanwhile', async () => {
    const { list, requests, failOnce } = setup();
    await settle();
    list.more();
    await settle();
    expect(list.items()).toHaveLength(6);

    const refreshed = list.refresh();
    expect(list.items()).toHaveLength(6);
    expect(list.loading()).toBe(false);
    await refreshed;
    expect(requests.at(-1)?.page).toEqual({ offset: 0, limit: 6 });
    expect(list.items()).toHaveLength(6);
    expect(list.hasMore()).toBe(true);

    // "Show more" goes on from there, and a failed refresh changes nothing
    list.more();
    await settle();
    expect(list.items()).toHaveLength(7);
    failOnce();
    await list.refresh();
    expect(list.items()).toHaveLength(7);
    expect(list.failed()).toBe(false);
  });

  it('drops a refresh that arrives after the reader chose something else', async () => {
    const { list, params } = setup();
    await settle();
    const late = list.refresh();
    params.set('b');
    await late;
    await settle();
    expect(list.items()).toEqual(['b0', 'b1', 'b2']);
  });

  it('reloads from the first page', async () => {
    const { list, requests } = setup();
    await settle();
    list.more();
    await settle();
    list.reload();
    await settle();
    expect(list.items()).toEqual(['a0', 'a1', 'a2']);
    expect(requests.at(-1)?.page.offset).toBe(0);
  });
});
