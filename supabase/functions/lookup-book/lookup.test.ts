import { describe, expect, it } from 'vitest';

import {
  type BookStore,
  type LookupDeps,
  type NewBook,
  type StoredBook,
  LookupError,
  MAX_PAGE,
  PAGE_SIZE,
  importBook,
  requestSchema,
  search,
} from './lookup.ts';
import { matchKey } from './normalize.ts';
import type { Fetch } from './sources.ts';

/** Answers known URLs (by path prefix) with JSON, everything else with 404. */
function fakeFetch(routes: Record<string, unknown>, calls: string[] = []): Fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    const key = Object.keys(routes).find((k) => `${url.host}${url.pathname}`.startsWith(k));
    if (!key) return new Response('not found', { status: 404 });
    const body = routes[key];
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as Fetch;
}

/** A stored row for tests: work and title-author key are optional. */
type Row = Omit<StoredBook, 'work_id' | 'match_key'> &
  Partial<Pick<StoredBook, 'work_id' | 'match_key'>>;

function memoryStore(initial: Row[] = []) {
  const books: StoredBook[] = initial.map((b) => ({ work_id: null, match_key: '', ...b }));
  const inserted: NewBook[] = [];
  const store: BookStore = {
    findByExternal: async (source, ids) =>
      books.filter((b) => b.external_source === source && ids.includes(b.external_id ?? '')),
    findByIsbn: async (isbns) => books.filter((b) => b.isbn13 && isbns.includes(b.isbn13)),
    findByWork: async (works) => books.filter((b) => b.work_id && works.includes(b.work_id)),
    matchBooks: async (items) => {
      const keys = items.map((i) => matchKey(i.title, i.author));
      return books.filter((b) => keys.includes(b.match_key));
    },
    takenSlugs: async (slugs) => new Set(books.map((b) => b.slug).filter((s) => slugs.includes(s))),
    insert: async (book) => {
      if (books.some((b) => b.slug === book.slug)) return null;
      const row: StoredBook = {
        id: `id-${books.length + 1}`,
        slug: book.slug,
        isbn13: book.isbn13,
        external_source: book.external_source,
        external_id: book.external_id,
        work_id: book.work_id,
        match_key: matchKey(book.title, book.authors[0]),
      };
      books.push(row);
      inserted.push(book);
      return row;
    },
  };
  return { store, books, inserted };
}

const OL_EDITION = {
  key: '/books/OL22597282M',
  title: 'Dune',
  authors: [{ key: '/authors/OL79034A' }],
  works: [{ key: '/works/OL893414W' }],
  publishers: ['Ace Books'],
  publish_date: '1987',
  number_of_pages: 535,
  isbn_10: ['0441172717'],
  covers: [15166231],
};
const OL_WORK = {
  key: '/works/OL893414W',
  title: 'Dune',
  subjects: ['Fiction', 'Science fiction'],
  covers: [11481354],
};
const OL_ROUTES = {
  'openlibrary.org/books/OL22597282M.json': OL_EDITION,
  'openlibrary.org/works/OL893414W.json': OL_WORK,
  'openlibrary.org/authors/OL79034A.json': { name: 'Frank Herbert' },
};

const deps = (fetch: Fetch, store: BookStore, googleKey: string | null = null): LookupDeps => ({
  fetch,
  store,
  googleKey,
  // the "JPEG" of a test cover: a dark board with an orange band
  decodeJpeg: () => {
    const data = new Uint8Array(40 * 60 * 4);
    for (let i = 0; i < 40 * 60; i++) {
      data.set(i % 40 > 30 ? [226, 120, 58, 255] : [22, 43, 77, 255], i * 4);
    }
    return { data, width: 40, height: 60 };
  },
});

const jpegCover = () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { status: 200 });

describe('request schema', () => {
  it('accepts a search and an import', () => {
    expect(requestSchema.safeParse({ action: 'search', query: 'dune' }).success).toBe(true);
    expect(
      requestSchema.safeParse({ action: 'import', source: 'openlibrary', id: 'OL1M' }).success,
    ).toBe(true);
  });
  it('rejects ids that do not belong to the source', () => {
    expect(
      requestSchema.safeParse({ action: 'import', source: 'openlibrary', id: '../authors/x' })
        .success,
    ).toBe(false);
    expect(
      requestSchema.safeParse({ action: 'import', source: 'googlebooks', id: 'a/b?c=d' }).success,
    ).toBe(false);
    expect(requestSchema.safeParse({ action: 'search', query: 'x' }).success).toBe(false);
  });
  it('accepts a page from 1 to MAX_PAGE and defaults to the first', () => {
    const first = requestSchema.parse({ action: 'search', query: 'dune' });
    expect(first).toMatchObject({ page: 1 });
    for (const page of [0, MAX_PAGE + 1, 1.5, '2']) {
      expect(requestSchema.safeParse({ action: 'search', query: 'dune', page }).success).toBe(
        false,
      );
    }
  });
});

describe('importBook', () => {
  it('fetches an Open Library edition and stores it with a free slug', async () => {
    const { store, inserted } = memoryStore([
      { id: 'x', slug: 'dune', isbn13: null, external_source: 'manual', external_id: null },
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'openlibrary', 'OL22597282M');
    expect(book.slug).toBe('dune-herbert');
    expect(inserted[0]).toMatchObject({
      external_source: 'openlibrary',
      external_id: 'OL22597282M',
      work_id: 'OL893414W',
      title: 'Dune',
      authors: ['Frank Herbert'],
      publisher: 'Ace Books',
      published_year: 1987,
      pages: 535,
      isbn13: '9780441172719',
      cover_url: 'https://covers.openlibrary.org/b/id/15166231-L.jpg',
      genres: ['science_fiction'],
      // the cover image is not there: the book is stored all the same
      cover_c1: null,
      cover_c2: null,
    });
  });

  it('stores the two colours of the cover, read from its medium image', async () => {
    const calls: string[] = [];
    const { store, inserted } = memoryStore();
    const routes = { ...OL_ROUTES, 'covers.openlibrary.org/b/id/15166231-M.jpg': jpegCover() };
    await importBook(deps(fakeFetch(routes, calls), store), 'openlibrary', 'OL22597282M');
    expect(inserted[0]).toMatchObject({ cover_c1: '#162b4d', cover_c2: '#e2783a' });
    expect(calls.at(-1)).toBe('https://covers.openlibrary.org/b/id/15166231-M.jpg');
  });

  it('returns a stored record without asking Open Library', async () => {
    const calls: string[] = [];
    const { store } = memoryStore([
      {
        id: 'b1',
        slug: 'dune',
        isbn13: null,
        external_source: 'openlibrary',
        external_id: 'OL22597282M',
      },
    ]);
    const book = await importBook(
      deps(fakeFetch(OL_ROUTES, calls), store),
      'openlibrary',
      'OL22597282M',
    );
    expect(book).toEqual({ id: 'b1', slug: 'dune' });
    expect(calls).toEqual([]);
  });

  it('returns the stored book with the same ISBN instead of a duplicate', async () => {
    const { store, inserted } = memoryStore([
      {
        id: 'b2',
        slug: 'dina',
        isbn13: '9780441172719',
        external_source: 'manual',
        external_id: null,
      },
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'openlibrary', 'OL22597282M');
    expect(book).toEqual({ id: 'b2', slug: 'dina' });
    expect(inserted).toEqual([]);
  });

  it('returns the stored book of the same Open Library work (another edition)', async () => {
    const { store, inserted } = memoryStore([
      {
        id: 'b3',
        slug: 'dina',
        isbn13: null,
        external_source: 'openlibrary',
        external_id: 'OL1M',
        work_id: 'OL893414W',
      },
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'openlibrary', 'OL22597282M');
    expect(book).toEqual({ id: 'b3', slug: 'dina' });
    expect(inserted).toEqual([]);
  });

  it('returns the stored book with the same title and first author from another source', async () => {
    const { store, inserted } = memoryStore([
      {
        id: 'b4',
        slug: 'dune',
        isbn13: null,
        external_source: 'googlebooks',
        external_id: 'abcdEFGH12',
        match_key: 'dune|frank herbert',
      },
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'openlibrary', 'OL22597282M');
    expect(book).toEqual({ id: 'b4', slug: 'dune' });
    expect(inserted).toEqual([]);
  });

  it("takes the work's authors when the edition names only a placeholder", async () => {
    const { store, inserted } = memoryStore();
    const routes = {
      ...OL_ROUTES,
      'openlibrary.org/books/OL22597282M.json': {
        ...OL_EDITION,
        authors: [{ key: '/authors/OL2965820A' }],
      },
      'openlibrary.org/works/OL893414W.json': {
        ...OL_WORK,
        authors: [{ author: { key: '/authors/OL79034A' } }],
      },
      'openlibrary.org/authors/OL2965820A.json': { name: '[author not identified]' },
    };
    await importBook(deps(fakeFetch(routes), store), 'openlibrary', 'OL22597282M');
    expect(inserted[0]?.authors).toEqual(['Frank Herbert']);
  });

  it('reports a missing record and an unavailable source', async () => {
    const { store } = memoryStore();
    await expect(
      importBook(deps(fakeFetch({}), store), 'openlibrary', 'OL1M'),
    ).rejects.toMatchObject({ code: 'not_found' });
    const down = fakeFetch({ 'openlibrary.org/books/': new Response('', { status: 503 }) });
    await expect(importBook(deps(down, store), 'openlibrary', 'OL1M')).rejects.toBeInstanceOf(
      LookupError,
    );
  });

  it('does not use Google Books without a key', async () => {
    const { store } = memoryStore();
    await expect(
      importBook(deps(fakeFetch({}), store), 'googlebooks', 'abcdEFGH12'),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('search', () => {
  const searchDoc = {
    docs: [
      {
        key: '/works/OL893414W',
        title: 'Dune',
        author_name: ['Frank Herbert'],
        first_publish_year: 1965,
        editions: {
          docs: [
            {
              key: '/books/OL22597282M',
              title: 'Dune',
              cover_i: 15166231,
              isbn: ['0441172717'],
              publisher: ['Ace Books'],
              publish_year: [1987],
            },
          ],
        },
      },
      { key: '/works/OL1W', title: '', author_name: [] },
    ],
  };

  it('returns Open Library editions and marks the ones already stored', async () => {
    const { store } = memoryStore([
      {
        id: 'b1',
        slug: 'dune',
        isbn13: '9780441172719',
        external_source: 'manual',
        external_id: null,
      },
    ]);
    const { results, hasMore } = await search(
      deps(fakeFetch({ 'openlibrary.org/search.json': searchDoc }), store),
      'dune',
      'sr',
    );
    expect(hasMore).toBe(false);
    expect(results).toEqual([
      {
        source: 'openlibrary',
        id: 'OL22597282M',
        title: 'Dune',
        authors: ['Frank Herbert'],
        year: 1987,
        publisher: 'Ace Books',
        isbn13: '9780441172719',
        cover_url: 'https://covers.openlibrary.org/b/id/15166231-M.jpg',
        work: 'OL893414W',
        slug: 'dune',
        book_id: 'b1',
      },
    ]);
  });

  it('shows one hit per book: other works with the same title and author are dropped', async () => {
    const { store } = memoryStore([
      {
        id: 'b5',
        slug: 'dina',
        isbn13: null,
        external_source: 'openlibrary',
        external_id: 'OL1M',
        work_id: 'OL893414W',
      },
    ]);
    const doc = searchDoc.docs[0]!;
    const twin = {
      ...doc,
      key: '/works/OL9W',
      title: 'Dune: Deluxe Edition',
      first_publish_year: 2019,
      editions: { docs: [{ key: '/books/OL9M', title: 'Dune: Deluxe Edition' }] },
    };
    const { results } = await search(
      deps(fakeFetch({ 'openlibrary.org/search.json': { docs: [doc, twin] } }), store),
      'dune',
      'sr',
    );
    expect(results.map((r) => [r.id, r.slug, r.book_id])).toEqual([['OL22597282M', 'dina', 'b5']]);
  });

  it('asks Google Books only with a key and when Open Library finds too little', async () => {
    const calls: string[] = [];
    const routes = {
      'openlibrary.org/search.json': { docs: [] },
      'www.googleapis.com/books/v1/volumes': {
        items: [
          {
            id: 'abcdEFGH12',
            volumeInfo: {
              title: 'Na Drini ćuprija',
              authors: ['Ivo Andrić'],
              publishedDate: '2011-05-01',
              industryIdentifiers: [{ type: 'ISBN_13', identifier: '9788652128632' }],
              imageLinks: { thumbnail: 'http://books.google.com/books/content?id=x&edge=curl' },
            },
          },
        ],
      },
    };
    const { store } = memoryStore();
    expect((await search(deps(fakeFetch(routes, calls), store), 'drina', 'sr')).results).toEqual(
      [],
    );
    expect(calls.some((c) => c.includes('googleapis'))).toBe(false);

    const withKey = (await search(deps(fakeFetch(routes), store, 'test-key'), 'drina', 'sr'))
      .results;
    expect(withKey).toHaveLength(1);
    expect(withKey[0]).toMatchObject({
      source: 'googlebooks',
      year: 2011,
      cover_url: 'https://books.google.com/books/content?id=x',
      slug: null,
    });
  });

  it('looks up an ISBN directly and skips it when the catalogue has it', async () => {
    const routes = { ...OL_ROUTES, 'openlibrary.org/isbn/9780441172719.json': OL_EDITION };
    const empty = memoryStore();
    const found = await search(deps(fakeFetch(routes), empty.store), '0-441-17271-7', 'en');
    expect(found.results.map((r) => r.id)).toEqual(['OL22597282M']);
    expect(found.hasMore).toBe(false);

    const stored = memoryStore([
      {
        id: 'b',
        slug: 'dune',
        isbn13: '9780441172719',
        external_source: 'manual',
        external_id: null,
      },
    ]);
    expect(await search(deps(fakeFetch(routes), stored.store), '9780441172719', 'en')).toEqual({
      results: [],
      hasMore: false,
    });
  });

  it('asks Open Library for the requested page and says when more pages exist', async () => {
    const calls: string[] = [];
    const routes = { 'openlibrary.org/search.json': { ...searchDoc, numFound: 25 } };
    const { store } = memoryStore();

    const second = await search(deps(fakeFetch(routes, calls), store), 'dune', 'sr', 2);
    expect(second.hasMore).toBe(true);
    expect(new URL(calls[0]).searchParams.get('page')).toBe('2');
    expect(new URL(calls[0]).searchParams.get('limit')).toBe(String(PAGE_SIZE));

    const third = await search(deps(fakeFetch(routes), store), 'dune', 'sr', 3);
    expect(third.hasMore).toBe(false);

    const capped = { 'openlibrary.org/search.json': { ...searchDoc, numFound: 5000 } };
    expect((await search(deps(fakeFetch(capped), store), 'dune', 'sr', MAX_PAGE)).hasMore).toBe(
      false,
    );
  });

  it('fills only the first page from Google Books', async () => {
    const calls: string[] = [];
    const routes = {
      'openlibrary.org/search.json': { docs: [], numFound: 0 },
      'www.googleapis.com/books/v1/volumes': { items: [] },
    };
    await search(deps(fakeFetch(routes, calls), memoryStore().store, 'key'), 'drina', 'sr', 2);
    expect(calls.some((c) => c.includes('googleapis'))).toBe(false);
  });

  it('fails when Open Library is down and nothing else answered', async () => {
    const down = fakeFetch({ 'openlibrary.org/search.json': new Response('', { status: 500 }) });
    await expect(search(deps(down, memoryStore().store), 'dune', 'sr')).rejects.toMatchObject({
      code: 'upstream',
    });
  });
});
