import { describe, expect, it } from 'vitest';

import {
  type BookStore,
  type LookupDeps,
  type NewBook,
  type StoredEdition,
  LookupError,
  MAX_PAGE,
  PAGE_SIZE,
  addEdition,
  editEdition,
  editions,
  importBook,
  preview,
  requestSchema,
  search,
  whoseIsbn,
} from './lookup.ts';
import type { Use } from './limits.ts';
import { matchKey } from './normalize.ts';
import type { Fetch } from './sources.ts';
import { type KnownTitle, wikimedia } from './titles.ts';

/** Answers known URLs (by path prefix) with JSON, everything else with 404. */
function fakeFetch(routes: Record<string, unknown>, calls: string[] = []): Fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    calls.push(url.toString());
    const key = Object.keys(routes).find((k) => `${url.host}${url.pathname}`.startsWith(k));
    if (!key) return new Response('not found', { status: 404 });
    const route = routes[key];
    const body = typeof route === 'function' ? route(url) : route;
    if (body instanceof Response) return body.clone();
    return new Response(JSON.stringify(body), { status: 200 });
  }) as Fetch;
}

const ID = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A stored edition for tests: only what the test is about has to be named. */
function row(book: Partial<StoredEdition> & { id: string }): StoredEdition {
  const title = book.title ?? 'Dune';
  const authors = book.authors ?? ['Frank Herbert'];
  return {
    slug: 'dune',
    isbn13: null,
    external_source: 'openlibrary',
    external_id: null,
    work_id: null,
    work_title: null,
    story_id: book.id,
    title,
    authors,
    genres: ['science_fiction'],
    first_year: 1965,
    publisher: null,
    published_year: null,
    language: null,
    cover_url: null,
    match_key: matchKey(title, authors[0]),
    ...book,
  };
}

function memoryStore(books: StoredEdition[] = [], titles = new Map<string, KnownTitle | null>()) {
  const inserted: NewBook[] = [];
  const mine = new Map<string, string>();
  const store: BookStore = {
    findByExternal: async (ids) => books.filter((b) => ids.includes(b.external_id ?? '')),
    findByIsbn: async (isbns) => books.filter((b) => b.isbn13 && isbns.includes(b.isbn13)),
    findByWork: async (works) => books.filter((b) => b.work_id && works.includes(b.work_id)),
    matchBooks: async (items) => {
      const keys = items.map((i) => matchKey(i.title, i.author));
      return books.filter((b) => keys.includes(b.match_key));
    },
    byId: async (id) => books.find((b) => b.id === id) ?? null,
    editionsOf: async (story) => books.filter((b) => b.story_id === story),
    takenSlugs: async (slugs) => new Set(books.map((b) => b.slug).filter((s) => slugs.includes(s))),
    insert: async (book) => {
      if (books.some((b) => b.slug === book.slug)) return null;
      const id = ID(100 + books.length);
      const stored = row({ ...book, id, story_id: book.story_id ?? id });
      books.push(stored);
      inserted.push(book);
      if (book.added_by) mine.set(id, book.added_by);
      return stored;
    },
    update: async (id, change) => {
      const book = books.find((b) => b.id === id);
      if (!book) return false;
      Object.assign(book, change);
      return true;
    },
    mayCorrect: async (book, reader) => mine.get(book) === reader,
    knownTitle: async (key) => titles.get(key),
    rememberTitle: async (key, known) => void titles.set(key, known),
  };
  return { store, books, inserted, titles };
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
  languages: [{ key: '/languages/eng' }],
  series: ['Dune (1); Sf Masterworks'],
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
  'openlibrary.org/search.json': { docs: [{ first_publish_year: 1965 }] },
};

const deps = (
  fetch: Fetch,
  store: BookStore,
  count: LookupDeps['count'] = async () => 0,
): LookupDeps => ({
  count,
  fetch,
  wikimedia: wikimedia(fetch, 'https://books.example'),
  store,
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
  const ok = (request: unknown) => requestSchema.safeParse(request).success;

  it('accepts every action', () => {
    expect(ok({ action: 'search', query: 'dune' })).toBe(true);
    expect(ok({ action: 'editions', work: 'OL893414W' })).toBe(true);
    expect(ok({ action: 'import', id: 'OL1M' })).toBe(true);
    expect(ok({ action: 'preview', id: 'OL893414W' })).toBe(true);
    expect(ok({ action: 'isbn', isbn: '978-0-441-17271-9', work: 'OL893414W' })).toBe(true);
    expect(ok({ action: 'add_edition', base: { id: 'OL1M' }, title: 'Dina' })).toBe(true);
    expect(ok({ action: 'edit_edition', book: ID(1), title: 'Dina' })).toBe(true);
    expect(ok({ action: 'edit_edition', book: ID(1), title: 'Dina', cover_of: null })).toBe(true);
  });
  it('rejects ids that are not Open Library ids', () => {
    expect(ok({ action: 'import', id: '../authors/x' })).toBe(false);
    expect(ok({ action: 'editions', work: 'OL1M' })).toBe(false);
    expect(ok({ action: 'add_edition', base: { book: 'x' }, title: 'Dina' })).toBe(false);
    expect(ok({ action: 'search', query: 'x' })).toBe(false);
    const cover_of = 'https://covers.openlibrary.org/b/id/1-L.jpg';
    expect(ok({ action: 'edit_edition', book: ID(1), title: 'Dina', cover_of })).toBe(false);
  });
  it('accepts a page from 1 to MAX_PAGE and defaults to the first', () => {
    expect(requestSchema.parse({ action: 'search', query: 'dune' })).toMatchObject({ page: 1 });
    for (const page of [0, MAX_PAGE + 1, 1.5, '2']) {
      expect(ok({ action: 'search', query: 'dune', page })).toBe(false);
    }
  });
  it('cleans what a reader writes about an edition and refuses what cannot be', () => {
    const add = { action: 'add_edition', base: { book: ID(1) }, title: ' Dina ' };
    expect(
      requestSchema.parse({ ...add, publisher: ' ', year: 2019, isbn: '0-441-17271-7' }),
    ).toMatchObject({
      title: 'Dina',
      publisher: null,
      year: 2019,
      isbn: '9780441172719',
      language: null,
      pages: null,
    });
    for (const wrong of [
      { title: '  ' },
      { year: 1200 },
      { year: 3000 },
      { isbn: '9780441172710' },
      { language: 'srpski' },
      { pages: 0 },
    ]) {
      expect(ok({ ...add, ...wrong })).toBe(false);
    }
  });
});

describe('importBook', () => {
  it('stores an Open Library edition with its language, series and the first year', async () => {
    const { store, inserted } = memoryStore([
      row({ id: ID(1), slug: 'dune', title: 'Dune', authors: ['Somebody Else'] }),
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'OL22597282M');
    expect(book.slug).toBe('dune-herbert');
    expect(inserted[0]).toMatchObject({
      external_source: 'openlibrary',
      external_id: 'OL22597282M',
      work_id: 'OL893414W',
      work_title: 'Dune',
      story_id: null,
      added_by: null,
      title: 'Dune',
      authors: ['Frank Herbert'],
      publisher: 'Ace Books',
      published_year: 1987,
      first_year: 1965,
      language: 'en',
      series: 'Dune (1)',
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
    await importBook(deps(fakeFetch(routes, calls), store), 'OL22597282M');
    expect(inserted[0]).toMatchObject({ cover_c1: '#162b4d', cover_c2: '#e2783a' });
    expect(calls.at(-1)).toBe('https://covers.openlibrary.org/b/id/15166231-M.jpg');
  });

  it("tells the work's cover apart for an edition without one, with its colours", async () => {
    const { store, inserted } = memoryStore();
    const routes = {
      ...OL_ROUTES,
      'openlibrary.org/books/OL22597282M.json': { ...OL_EDITION, covers: undefined },
      'covers.openlibrary.org/b/id/11481354-M.jpg': jpegCover(),
    };
    await importBook(deps(fakeFetch(routes), store), 'OL22597282M');
    expect(inserted[0]).toMatchObject({
      cover_url: null,
      other_cover_url: 'https://covers.openlibrary.org/b/id/11481354-L.jpg',
      other_cover_shown: false,
      cover_c1: '#162b4d',
    });
  });

  it('returns a stored record without asking Open Library', async () => {
    const calls: string[] = [];
    const { store } = memoryStore([row({ id: ID(1), external_id: 'OL22597282M' })]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES, calls), store), 'OL22597282M');
    expect(book).toEqual({ id: ID(1), slug: 'dune' });
    expect(calls).toEqual([]);
  });

  it('returns the stored edition with the same ISBN instead of a duplicate', async () => {
    const { store, inserted } = memoryStore([
      row({ id: ID(2), slug: 'dina', isbn13: '9780441172719', external_source: 'manual' }),
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'OL22597282M');
    expect(book).toEqual({ id: ID(2), slug: 'dina' });
    expect(inserted).toEqual([]);
  });

  it('stores another edition of a stored work as an entry of its own, in the same story', async () => {
    const { store, inserted } = memoryStore([
      row({
        id: ID(3),
        slug: 'dina',
        title: 'Dina',
        authors: ['Frenk Herbert'],
        genres: ['classics'],
        first_year: 1963,
        external_id: 'OL1M',
        work_id: 'OL893414W',
      }),
    ]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'OL22597282M');
    expect(book.slug).toBe('dune');
    // what belongs to the book is taken from its first edition
    expect(inserted[0]).toMatchObject({
      story_id: ID(3),
      title: 'Dune',
      authors: ['Frenk Herbert'],
      genres: ['classics'],
      first_year: 1963,
      publisher: 'Ace Books',
    });
  });

  it('joins a stored book with the same title and first author, and tells it apart by year', async () => {
    const { store, inserted } = memoryStore([row({ id: ID(4), external_source: 'manual' })]);
    const book = await importBook(deps(fakeFetch(OL_ROUTES), store), 'OL22597282M');
    expect(book.slug).toBe('dune-1987');
    expect(inserted[0]?.story_id).toBe(ID(4));
  });

  it('stores a work without an edition once, and not when an edition is stored', async () => {
    const fresh = memoryStore();
    await importBook(deps(fakeFetch(OL_ROUTES), fresh.store), 'OL893414W');
    expect(fresh.inserted[0]).toMatchObject({
      external_id: 'OL893414W',
      work_id: 'OL893414W',
      published_year: null,
      first_year: 1965,
      cover_url: 'https://covers.openlibrary.org/b/id/11481354-L.jpg',
    });
    const known = memoryStore([row({ id: ID(5), work_id: 'OL893414W' })]);
    expect(await importBook(deps(fakeFetch(OL_ROUTES), known.store), 'OL893414W')).toEqual({
      id: ID(5),
      slug: 'dune',
    });
    expect(known.inserted).toEqual([]);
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
    await importBook(deps(fakeFetch(routes), store), 'OL22597282M');
    expect(inserted[0]?.authors).toEqual(['Frank Herbert']);
  });

  it('reports a missing record and an unavailable source', async () => {
    const { store } = memoryStore();
    await expect(importBook(deps(fakeFetch({}), store), 'OL1M')).rejects.toMatchObject({
      code: 'not_found',
    });
    const down = fakeFetch({ 'openlibrary.org/books/': new Response('', { status: 503 }) });
    await expect(importBook(deps(down, store), 'OL1M')).rejects.toBeInstanceOf(LookupError);
  });
});

describe('preview', () => {
  it('says what Open Library knows about a book and stores nothing', async () => {
    const { store, inserted } = memoryStore();
    const routes = {
      ...OL_ROUTES,
      'openlibrary.org/works/OL893414W.json': {
        ...OL_WORK,
        authors: [{ author: { key: '/authors/OL79034A' } }],
        description: {
          value:
            'Set on the **desert** planet [Arrakis](https://x.test).\r\n\r\n----------\r\nMore',
        },
      },
    };
    expect(await preview(deps(fakeFetch(routes), store), 'OL893414W')).toMatchObject({
      title: 'Dune',
      authors: ['Frank Herbert'],
      first_year: 1965,
      genres: ['science_fiction'],
      cover_url: 'https://covers.openlibrary.org/b/id/11481354-L.jpg',
      description: 'Set on the desert planet Arrakis.',
    });
    expect(inserted).toEqual([]);
    await expect(preview(deps(fakeFetch({}), store), 'OL1W')).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('editions', () => {
  const entry = (id: number, more: object) => ({
    key: `/books/OL${id}M`,
    title: 'Dune',
    publishers: ['Ace'],
    ...more,
  });

  it('lists printed editions once, those with a cover first, the newest first', async () => {
    const routes = {
      'openlibrary.org/works/OL893414W/editions.json': {
        entries: [
          entry(1, { publish_date: '1984', isbn_10: ['0441172717'] }),
          entry(2, { publish_date: 'August 1, 1978', covers: [7], number_of_pages: 533 }),
          entry(3, { publish_date: '2005', covers: [-1], isbn_13: ['9780441172719'] }),
          entry(4, { publish_date: '2010', physical_format: 'Audio CD', covers: [9] }),
          entry(5, { publish_date: '2011', publishers: ['Audible Studios'] }),
          entry(6, { title: 'Dina', publish_date: '2019', languages: [{ key: '/languages/srp' }] }),
          entry(7, { title: 'Dina', publish_date: '2019' }),
          entry(8, { title: undefined }),
        ],
      },
    };
    const found = await editions(deps(fakeFetch(routes), memoryStore().store), 'OL893414W');
    expect(found.map((e) => e.id)).toEqual(['OL2M', 'OL6M', 'OL1M']);
    expect(found[0]).toEqual({
      source: 'openlibrary',
      id: 'OL2M',
      title: 'Dune',
      language: null,
      publisher: 'Ace',
      year: 1978,
      pages: 533,
      isbn13: null,
      cover_url: 'https://covers.openlibrary.org/b/id/7-M.jpg',
    });
    expect(found[1]?.language).toBe('sr');
  });

  it('says when Open Library does not answer', async () => {
    const down = fakeFetch({ 'openlibrary.org/works/': new Response('', { status: 500 }) });
    await expect(editions(deps(down, memoryStore().store), 'OL1W')).rejects.toMatchObject({
      code: 'upstream',
    });
  });
});

describe('editions described by a reader', () => {
  const base = () =>
    memoryStore([
      row({ id: ID(1), work_id: 'OL893414W', publisher: 'Berkley', published_year: 1978 }),
      row({ id: ID(2), slug: 'emma', title: 'Emma', authors: ['Jane'], isbn13: '9788652139699' }),
    ]);
  const add = (fields: object) => {
    const request = requestSchema.parse({
      action: 'add_edition',
      base: { book: ID(1) },
      title: 'Dina',
      publisher: 'Izdavač',
      year: 2019,
      language: 'sr',
      ...fields,
    });
    if (request.action !== 'add_edition') throw new Error('not an edition');
    return request;
  };

  it('joins the book it was found by and takes its author, genres and first year', async () => {
    const { store, inserted } = base();
    const book = await addEdition(deps(fakeFetch({}), store), 'dina', add({ pages: 640 }));
    expect(book.slug).toBe('dina');
    expect(inserted[0]).toEqual({
      slug: 'dina',
      external_source: 'manual',
      external_id: null,
      work_id: 'OL893414W',
      work_title: 'Dune',
      story_id: ID(1),
      added_by: 'dina',
      title: 'Dina',
      authors: ['Frank Herbert'],
      genres: ['science_fiction'],
      first_year: 1965,
      publisher: 'Izdavač',
      published_year: 2019,
      language: 'sr',
      pages: 640,
      isbn13: null,
      series: null,
      cover_url: null,
      other_cover_url: null,
      other_cover_shown: false,
      cover_c1: null,
      cover_c2: null,
    });
  });

  describe('with the cover of another edition', () => {
    const routes = {
      ...OL_ROUTES,
      'covers.openlibrary.org/b/id/15166231-M.jpg': jpegCover(),
      'openlibrary.org/books/OL9M.json': {
        key: '/books/OL9M',
        works: [{ key: '/works/OL9W' }],
        covers: [9],
      },
    };
    const shown = {
      other_cover_url: 'https://covers.openlibrary.org/b/id/15166231-L.jpg',
      other_cover_shown: true,
      cover_c1: '#162b4d',
      cover_c2: '#e2783a',
    };

    it('takes it from Open Library or from the site, always of the same book', async () => {
      const { store, inserted, books } = base();
      const run = (cover_of: object, title: string) =>
        addEdition(deps(fakeFetch(routes), store), 'dina', add({ cover_of, title }));
      await run({ id: 'OL22597282M' }, 'Dina');
      expect(inserted[0]).toMatchObject({ ...shown, cover_url: null });

      const stored = books[0]!;
      stored.cover_url = shown.other_cover_url;
      await run({ book: ID(1) }, 'Dina 2');
      expect(inserted[1]).toMatchObject(shown);

      await expect(run({ id: 'OL9M' }, 'Dina 3')).rejects.toMatchObject({ code: 'not_found' });
      await expect(run({ book: ID(2) }, 'Dina 4')).rejects.toMatchObject({ code: 'not_found' });
      expect(inserted).toHaveLength(2);
    });

    it('keeps, changes or drops it in a correction', async () => {
      const { store, books } = base();
      const at = deps(fakeFetch(routes), store);
      const { id } = await addEdition(at, 'dina', add({ cover_of: { id: 'OL22597282M' } }));
      const edit = async (fields: object) => {
        const request = requestSchema.parse({
          ...{ action: 'edit_edition', book: id, title: 'Dina' },
          ...fields,
        });
        if (request.action === 'edit_edition') await editEdition(at, 'dina', request);
        return books.at(-1);
      };
      expect(await edit({ year: 2021 })).toMatchObject({ ...shown, published_year: 2021 });
      expect(await edit({ cover_of: null })).toMatchObject({
        other_cover_url: null,
        other_cover_shown: false,
        cover_c1: null,
      });
      expect(await edit({ cover_of: { id: 'OL22597282M' } })).toMatchObject(shown);
    });
  });

  it('stores a book found outside first', async () => {
    const { store, books } = memoryStore();
    const request = add({ base: { id: 'OL22597282M' } });
    await addEdition(deps(fakeFetch(OL_ROUTES), store), 'dina', request);
    expect(books.map((b) => b.title)).toEqual(['Dune', 'Dina']);
    expect(books[1]?.story_id).toBe(books[0]?.id);
  });

  it('refuses an edition that is there already, and the ISBN of another book', async () => {
    const { store, inserted } = base();
    const same = add({ title: 'DUNE', publisher: 'berkley', year: 1978, language: 'en' });
    await expect(addEdition(deps(fakeFetch({}), store), 'dina', same)).rejects.toMatchObject({
      code: 'exists',
      edition: { book_id: ID(1), title: 'Dune', publisher: 'Berkley', year: 1978 },
    });
    const other = add({ isbn: '9788652139699' });
    await expect(addEdition(deps(fakeFetch({}), store), 'dina', other)).rejects.toMatchObject({
      code: 'other_book',
      edition: { title: 'Emma' },
    });
    await expect(
      addEdition(deps(fakeFetch({}), store), 'dina', add({ base: { book: ID(9) } })),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(inserted).toEqual([]);
  });

  it('is corrected only by the reader who described it', async () => {
    const { store, books } = base();
    const { id } = await addEdition(deps(fakeFetch({}), store), 'dina', add({}));
    const edit = (fields: object) => {
      const request = requestSchema.parse({ action: 'edit_edition', book: id, ...fields });
      if (request.action !== 'edit_edition') throw new Error('not a correction');
      return request;
    };
    await expect(
      editEdition(deps(fakeFetch({}), store), 'other', edit({ title: 'X' })),
    ).rejects.toMatchObject({ code: 'not_yours' });
    await editEdition(deps(fakeFetch({}), store), 'dina', edit({ title: 'Dina', year: 2020 }));
    expect(books.at(-1)).toMatchObject({ title: 'Dina', published_year: 2020, publisher: null });
    await expect(
      editEdition(
        deps(fakeFetch({}), store),
        'dina',
        edit({ title: 'Dina', isbn: '9788652139699' }),
      ),
    ).rejects.toMatchObject({ code: 'other_book' });
  });

  it('knows whose an ISBN is', async () => {
    const { store } = base();
    const routes = { ...OL_ROUTES, 'openlibrary.org/isbn/9780441172719.json': OL_EDITION };
    const ask = (isbn: string, book: string | null, work: string | null) =>
      whoseIsbn(deps(fakeFetch(routes), store), isbn, book, work);
    expect(await ask('9788652139699', ID(1), null)).toMatchObject({
      match: 'other',
      edition: { book_id: ID(2), title: 'Emma' },
    });
    expect(await ask('9780441172719', ID(1), null)).toMatchObject({
      match: 'same',
      edition: { id: 'OL22597282M', book_id: null, publisher: 'Ace Books', year: 1987 },
    });
    expect(await ask('9780441172719', null, 'OL893414W')).toMatchObject({ match: 'same' });
    expect(await ask('9780441172719', null, 'OL5W')).toMatchObject({ match: 'other' });
    expect(await ask('9780804429573', ID(1), null)).toEqual({ match: 'none', edition: null });
  });
});

describe('what a reader may ask', () => {
  const DESCRIBED = {
    ...{ title: 'Dina', publisher: 'Laguna', year: 2020, language: 'sr', pages: null, isbn: null },
  };
  /** Counts every use, and refuses the named ones for a minute. */
  function counter(...refused: Use[]) {
    const uses: Use[] = [];
    const count = async (use: Use) => {
      uses.push(use);
      return refused.includes(use) ? 60 : 0;
    };
    return { uses, count };
  }
  const isbn = '9780441172719';

  it('counts an import only when the book is not in the catalogue yet', async () => {
    const { store } = memoryStore();
    const { uses, count } = counter();
    const from = deps(fakeFetch(OL_ROUTES), store, count);
    const book = await importBook(from, 'OL22597282M');
    expect(uses).toEqual(['import']);
    expect(await importBook(from, 'OL22597282M')).toEqual(book);
    expect(uses).toEqual(['import']);
  });

  it('counts a described edition, and the book it stores first', async () => {
    const { store, books } = memoryStore();
    const { uses, count } = counter();
    const from = deps(fakeFetch(OL_ROUTES), store, count);
    const request = { action: 'add_edition' as const, base: { id: 'OL22597282M' }, ...DESCRIBED };
    const { id } = await addEdition(from, 'ana', request);
    expect(uses).toEqual(['import', 'manual']);
    // known already: nothing is stored, nothing is counted
    await expect(
      addEdition(from, 'ana', { ...request, base: { book: books[0].id } }),
    ).rejects.toMatchObject({ code: 'exists' });
    expect(uses).toEqual(['import', 'manual']);
    await editEdition(from, 'ana', { action: 'edit_edition', book: id, ...DESCRIBED, year: 2021 });
    expect(uses).toEqual(['import', 'manual', 'manual']);
  });

  it('counts questions to Open Library: searches, lists of editions, previews and ISBNs', async () => {
    const { store } = memoryStore([row({ id: ID(1), isbn13: isbn })]);
    const { uses, count } = counter();
    const from = deps(fakeFetch(OL_ROUTES), store, count);
    await whoseIsbn(from, isbn, null, null);
    expect(uses).toEqual([]);
    await whoseIsbn(from, '9780306406157', null, null);
    await preview(from, 'OL893414W').catch(() => null);
    await search(from, 'Dune', 'en').catch(() => null);
    await editions(from, 'OL893414W').catch(() => null);
    expect(uses).toEqual(['search', 'search', 'search', 'editions']);
  });

  it('asks nobody and stores nothing for a reader who has to wait', async () => {
    const { store, inserted } = memoryStore([row({ id: ID(1) })]);
    const calls: string[] = [];
    const { count } = counter('search', 'editions', 'import', 'manual');
    const from = deps(fakeFetch(OL_ROUTES, calls), store, count);
    const described = { action: 'add_edition' as const, base: { book: ID(1) }, ...DESCRIBED };
    const refused = { code: 'too_many', wait: 60 };
    await expect(search(from, 'Dune', 'en')).rejects.toMatchObject(refused);
    await expect(editions(from, 'OL893414W')).rejects.toMatchObject(refused);
    await expect(preview(from, 'OL893414W')).rejects.toMatchObject(refused);
    await expect(importBook(from, 'OL22597282M')).rejects.toMatchObject(refused);
    await expect(addEdition(from, 'ana', described)).rejects.toMatchObject(refused);
    expect(calls).toEqual([]);
    expect(inserted).toEqual([]);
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
        edition_count: 156,
        cover_i: 11481354,
        language: ['pol', 'eng'],
        editions: {
          docs: [
            {
              key: '/books/OL22597282M',
              title: 'Dune',
              cover_i: 15166231,
              isbn: ['0441172717'],
              publisher: ['Ace Books'],
              publish_year: [1987],
              language: ['eng'],
            },
          ],
        },
      },
      { key: '/works/OL1W', title: '', author_name: [] },
    ],
  };
  const doc = searchDoc.docs[0]!;
  /** The titles remembered as unknown, so that no test asks Wikidata without meaning to. */
  const asked = () => new Map<string, KnownTitle | null>([['dune', null]]);

  it('returns one hit per work and marks the ones whose book is stored', async () => {
    const { store } = memoryStore(
      [row({ id: ID(1), slug: 'dina', title: 'Dina', isbn13: '9780441172719', story_id: ID(7) })],
      asked(),
    );
    const fetch = fakeFetch({ 'openlibrary.org/search.json': searchDoc });
    const { results, hasMore } = await search(deps(fetch, store), 'dune', 'sr');
    expect(hasMore).toBe(false);
    expect(results).toEqual([
      {
        source: 'openlibrary',
        id: 'OL22597282M',
        work: 'OL893414W',
        title: 'Dune',
        original_title: null,
        authors: ['Frank Herbert'],
        year: 1987,
        first_year: 1965,
        publisher: 'Ace Books',
        language: 'en',
        isbn13: '9780441172719',
        cover_url: 'https://covers.openlibrary.org/b/id/15166231-M.jpg',
        editions: 156,
        exact: false,
        slug: 'dina',
        book_id: ID(1),
        story_id: ID(7),
        known_as: null,
      },
    ]);
  });

  it('stands for a work only with an edition the reader can expect', async () => {
    const edition = (title: string, language: string) => ({
      docs: [
        {
          ...doc,
          language: ['eng', 'srp', language],
          editions: { docs: [{ ...doc.editions!.docs[0]!, title, language: [language] }] },
        },
      ],
    });
    const hit = async (title: string, language: string, query: string) => {
      const { store } = memoryStore([], new Map([[query, null]]));
      const routes = { 'openlibrary.org/search.json': edition(title, language) };
      return (await search(deps(fakeFetch(routes), store), query, 'sr')).results[0];
    };
    // a Serbian edition: with its own title, and the original one beside it
    expect(await hit('Dina', 'srp', 'frank herbert')).toMatchObject({
      id: 'OL22597282M',
      title: 'Dina',
      original_title: 'Dune',
      language: 'sr',
    });
    // a Korean one the reader did not ask for: the work itself
    expect(await hit('듄', 'kor', 'dune')).toMatchObject({
      id: 'OL893414W',
      title: 'Dune',
      year: null,
      publisher: null,
      isbn13: null,
      language: null,
      cover_url: 'https://covers.openlibrary.org/b/id/11481354-M.jpg',
    });
    // one in a language nobody named, with a foreign title
    expect(await hit('Les enfants de Dune', 'und', 'herbert')).toMatchObject({ title: 'Dune' });
    // a Polish one whose title they typed
    expect(await hit('Diuna', 'pol', 'diuna')).toMatchObject({ title: 'Diuna', language: 'pl' });
  });

  it('shows one hit per book: other works with the same title and author are dropped', async () => {
    const { store } = memoryStore([row({ id: ID(5), work_id: 'OL893414W' })], asked());
    const twin = { ...doc, key: '/works/OL9W', title: 'Dune: Deluxe Edition', editions: undefined };
    const routes = { 'openlibrary.org/search.json': { docs: [doc, twin], numFound: 2 } };
    const { results } = await search(deps(fakeFetch(routes), store), 'dune', 'sr');
    expect(results.map((r) => [r.id, r.book_id])).toEqual([['OL22597282M', ID(5)]]);
  });

  it('looks up an ISBN directly and skips it when the catalogue has it', async () => {
    const routes = { ...OL_ROUTES, 'openlibrary.org/isbn/9780441172719.json': OL_EDITION };
    const empty = memoryStore();
    const found = await search(deps(fakeFetch(routes), empty.store), '0-441-17271-7', 'en');
    expect(found.results).toMatchObject([
      { id: 'OL22597282M', exact: true, publisher: 'Ace Books', first_year: 1965 },
    ]);
    expect(found.hasMore).toBe(false);

    const stored = memoryStore([row({ id: ID(1), isbn13: '9780441172719' })]);
    expect(await search(deps(fakeFetch(routes), stored.store), '9780441172719', 'en')).toEqual({
      results: [],
      maybe: [],
      hasMore: false,
    });
  });

  it('asks Open Library for the requested page and says when more pages exist', async () => {
    const calls: string[] = [];
    const routes = { 'openlibrary.org/search.json': { ...searchDoc, numFound: 25 } };
    const { store } = memoryStore();

    const second = await search(deps(fakeFetch(routes, calls), store), 'dune', 'sr', 2);
    expect(second.hasMore).toBe(true);
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0]!).searchParams.get('page')).toBe('2');
    expect(new URL(calls[0]!).searchParams.get('limit')).toBe(String(PAGE_SIZE));

    const third = await search(deps(fakeFetch(routes), store), 'dune', 'sr', 3);
    expect(third.hasMore).toBe(false);

    const capped = { 'openlibrary.org/search.json': { ...searchDoc, numFound: 5000 } };
    expect((await search(deps(fakeFetch(capped), store), 'dune', 'sr', MAX_PAGE)).hasMore).toBe(
      false,
    );
  });

  it('fails when Open Library is down', async () => {
    const down = fakeFetch({ 'openlibrary.org/search.json': new Response('', { status: 500 }) });
    await expect(search(deps(down, memoryStore().store), 'dune', 'sr')).rejects.toMatchObject({
      code: 'upstream',
    });
  });

  describe('titles in other languages', () => {
    const work = (id: string, title: string, author: string, year: number, editions: number) => ({
      key: `/works/${id}`,
      title,
      author_name: [author],
      first_publish_year: year,
      edition_count: editions,
      language: ['eng'],
    });
    const foundation = work('OL46125W', 'Foundation', 'Isaac Asimov', 1951, 101);
    const robot = work('OL46W', 'I, Robot', 'Isaac Asimov', 1950, 90);
    const mars = [
      work('OL1W', 'Red Mars & Green Mars', 'Kim Stanley Robinson', 1993, 1),
      work('OL2W', 'Red Mars', 'Kim Stanley Robinson', 1992, 37),
      work('OL3W', 'Blue Mars', 'Kim Stanley Robinson', 1996, 31),
    ];
    const entities = {
      Q753894: {
        labels: { en: { value: 'Foundation' }, sr: { value: 'Задужбина' } },
        claims: {
          P50: [{ mainsnak: { datavalue: { value: { id: 'Q34981' } } } }],
          P648: [{ mainsnak: { datavalue: { value: 'OL46125W' } } }],
        },
      },
      Q34981: {
        labels: { en: { value: 'Isaac Asimov' } },
        descriptions: { en: { value: 'American writer and biochemist' } },
      },
    };
    const wikidata = (url: URL) =>
      url.searchParams.get('action') === 'wbgetentities'
        ? { entities }
        : url.searchParams.get('gsrsearch')?.startsWith('"zadužbina" OR "задужбина" ')
          ? { query: { pages: [{ title: 'Q753894', index: 1 }] } }
          : { batchcomplete: true };
    const wikipedia = (url: URL) => ({
      query: {
        search: url.searchParams.get('srsearch')?.includes('mars')
          ? [
              { snippet: 'Kim Stanley Robinson, Crveni Mars 1992. Zeleni Mars 1993.' },
              { snippet: 'Roman: Kim Stanley Robinson, Blue Mars (Plavi Mars) Novela' },
            ]
          : url.searchParams.get('srsearch')?.includes('svetlost dana')
            ? [{ title: 'Isak Asimov', snippet: 'poznat po romanu Svetlost dana' }]
            : [],
        pages: [{ index: 1, title: 'Isak Asimov', pageprops: { wikibase_item: 'Q34981' } }],
      },
    });
    const routes = {
      'www.wikidata.org/w/api.php': wikidata,
      'sr.wikipedia.org/w/api.php': { query: { search: [] } },
      'hr.wikipedia.org/w/api.php': wikipedia,
      'sh.wikipedia.org/w/api.php': { query: { search: [] } },
      'bs.wikipedia.org/w/api.php': { query: { search: [] } },
      'openlibrary.org/search.json': (url: URL) => {
        const q = url.searchParams.get('q') ?? '';
        if (q === 'key:/works/OL46125W') return { docs: [foundation] };
        if (q === 'author:"Isaac Asimov"') return { docs: [robot, foundation] };
        if (q.includes('svetlost dana')) return { docs: [] };
        if (q === 'title:"Blue Mars"' || q.startsWith('author:"kim stanley robinson" (')) {
          return { docs: mars };
        }
        return { docs: q.includes('mars') ? [] : [doc] };
      },
    };

    it('finds a title typed without accents, and forgets no other spelling for it', async () => {
      const calls: string[] = [];
      const word = (snippet: string) => ({ query: { search: [{ title: 'x', snippet }] } });
      const spelled = {
        ...routes,
        'sh.wikipedia.org/w/api.php': (url: URL) =>
          url.searchParams.get('srsearch')?.startsWith('zaduzbina OR ')
            ? word('<span class="searchmatch">Zadužbina</span>')
            : { query: { search: [] } },
        'openlibrary.org/search.json': (url: URL) =>
          url.searchParams.get('q') === 'key:/works/OL46125W'
            ? { docs: [foundation] }
            : { docs: [] },
      };
      const { store, titles } = memoryStore();
      const found = await search(deps(fakeFetch(spelled, calls), store), 'zaduzbina', 'sr');
      expect(found.results.map((r) => [r.title, r.known_as])).toEqual([
        ['Foundation', 'Zaduzbina'],
      ]);
      expect([...titles.keys()]).toEqual(['zaduzbina']);

      // nobody knows it without accents: with them it is asked again
      const other = memoryStore([], new Map([['zaduzbina', null]]));
      const none = await search(deps(fakeFetch(spelled), other.store), 'zaduzbina', 'sr');
      expect(none.results).toEqual([]);
      const written = await search(deps(fakeFetch(spelled), other.store), 'Zadužbina', 'sr');
      expect(written.results).toHaveLength(1);
      // and what was found holds for every spelling
      expect(other.titles.get('zaduzbina')?.original_title).toBe('Foundation');
      const again = await search(deps(fakeFetch(spelled), other.store), 'задужбина', 'sr');
      expect(again.results).toHaveLength(1);
    });

    it('remembers nothing when the accents could not be asked for', async () => {
      const busy = {
        ...routes,
        'sh.wikipedia.org/w/api.php': new Response('busy', { status: 503 }),
        'openlibrary.org/search.json': { docs: [] },
      };
      const { store, titles } = memoryStore();
      await search(deps(fakeFetch(busy), store), 'covek praznih saka', 'sr');
      expect(titles.size).toBe(0);
    });

    it('asks Open Library for "đ" typed as "dj", and in Latin letters', async () => {
      const asked: string[] = [];
      const library = (url: URL) => {
        asked.push(url.searchParams.get('q') ?? '');
        return { docs: [work('OL5W', 'Anđeli i demoni', 'Dan Brown', 2000, 30)] };
      };
      const only = { ...routes, 'openlibrary.org/search.json': library };
      for (const typed of ['andjeli i demoni', 'Анђели и демони', 'dune']) {
        await search(deps(fakeFetch(only), memoryStore().store), typed, 'sr');
      }
      expect(asked).toEqual([
        '(andjeli i demoni) OR (anđeli i demoni)',
        '(Анђели и демони) OR (anđeli i demoni) OR (andjeli i demoni)',
        'dune',
      ]);
    });

    it('finds the book first, says why it is there, and remembers the answer', async () => {
      const calls: string[] = [];
      const { store, titles } = memoryStore();
      const run = (lang: string) =>
        search(deps(fakeFetch(routes, calls), store), 'zadužbina', lang);
      const { results } = await run('sr');
      expect(results.map((r) => [r.title, r.known_as])).toEqual([
        ['Foundation', 'Zadužbina'],
        ['Dune', null],
      ]);
      expect(titles.get('zaduzbina')).toEqual({
        original_title: 'Foundation',
        author: 'Isaac Asimov',
        work: 'OL46125W',
      });
      const before = calls.filter((url) => url.includes('wikidata')).length;
      // whichever the language of the site
      expect((await run('en')).results[0]?.known_as).toBe('Zadužbina');
      expect(calls.filter((url) => url.includes('wikidata'))).toHaveLength(before);
    });

    it('asks Wikipedia for a title nobody has as a name of a book', async () => {
      const { store, titles } = memoryStore();
      const run = async (query: string) => {
        const { results } = await search(deps(fakeFetch(routes), store), query, 'sr');
        return results.map((r) => [r.title, r.known_as]);
      };
      expect(await run('plavi mars')).toEqual([['Blue Mars', 'Plavi mars']]);
      // only the author and the year are known: his book of that year that shares a word
      expect(await run('crveni mars')).toEqual([['Red Mars', 'Crveni mars']]);
      expect(titles.get('crveni mars')).toEqual({
        original_title: 'Red Mars',
        author: 'Kim Stanley Robinson',
        work: 'OL2W',
      });
    });

    it('offers the books of the author when nobody says which one it is', async () => {
      const calls: string[] = [];
      const { store, titles } = memoryStore();
      const run = () => search(deps(fakeFetch(routes, calls), store), 'svetlost dana', 'sr');
      const page = await run();
      expect(page.results).toEqual([]);
      expect(page.maybe.map((hit) => hit.title)).toEqual(['Foundation', 'I, Robot']);
      const author = { original_title: null, author: 'Isaac Asimov', work: null };
      expect(titles.get('svetlost dana')).toEqual(author);
      const before = calls.filter((url) => url.includes('wiki')).length;
      expect((await run()).maybe).toHaveLength(2);
      expect(calls.filter((url) => url.includes('wiki'))).toHaveLength(before);
    });

    it('shows a found work in the language of the reader, otherwise in English', async () => {
      const wish = work('OL11W', 'Ostatnie życzenie', 'Andrzej Sapkowski', 1993, 40);
      const chinese = [{ key: '/books/OL12M', title: '最後的願望', language: ['eng'] }];
      const last = { original_title: 'The Last Wish', author: 'Andrzej Sapkowski', work: 'OL11W' };
      const polish = memoryStore([], new Map([['poslednja zelja', last]]));
      const only = {
        'openlibrary.org/search.json': (url: URL) => ({
          docs: url.searchParams.get('q')?.startsWith('key:')
            ? [{ ...wish, editions: { docs: chinese } }]
            : [],
        }),
      };
      const found = await search(deps(fakeFetch(only), polish.store), 'poslednja želja', 'sr');
      expect(found.results).toMatchObject([
        { title: 'Ostatnie życzenie', original_title: 'The Last Wish', language: null },
      ]);

      const editions = (language: string | null) => {
        const found = { sr: ['OL7M', 'Kafka na obali mora', 'srp'], en: ['OL8M', 'Kafka', 'eng'] };
        const [id, title, code] = found[language === 'sr' ? 'sr' : 'en'];
        return { docs: [{ key: `/books/${id}`, title, language: [code] }] };
      };
      const known = new Map([
        ['kafka', { original_title: 'Kafka on the Shore', author: 'M', work: 'OL6W' }],
      ]);
      const kafka = (translated: boolean) => ({
        'openlibrary.org/search.json': (url: URL) =>
          url.searchParams.get('q') === 'key:/works/OL6W'
            ? {
                docs: [
                  {
                    ...work('OL6W', '海辺のカフカ', '村上春樹', 2002, 61),
                    editions: editions(translated ? url.searchParams.get('lang') : 'en'),
                  },
                ],
              }
            : { docs: [] },
      });
      const first = async (translated: boolean) => {
        const { store } = memoryStore([], new Map(known));
        const { results } = await search(deps(fakeFetch(kafka(translated)), store), 'kafka', 'sr');
        return results[0]?.title;
      };
      expect(await first(true)).toBe('Kafka na obali mora');
      expect(await first(false)).toBe('Kafka');
    });

    it('does not follow a link to a book by somebody else', async () => {
      const wrong = work('OL9W', 'Derriere le miroir', 'Jean Mohr', 1980, 1);
      const souls = work('OL10W', 'Dead Souls', 'Nikolai Gogol', 1842, 300);
      const known = { original_title: 'Dead Souls', author: 'Nikolai Gogol', work: 'OL9W' };
      const { store } = memoryStore([], new Map([['mrtve duse', known]]));
      const linked = {
        'openlibrary.org/search.json': (url: URL) => {
          const q = url.searchParams.get('q');
          if (q === 'key:/works/OL9W') return { docs: [wrong] };
          return { docs: q === 'Dead Souls Nikolai Gogol' ? [souls] : [] };
        },
      };
      const { results } = await search(deps(fakeFetch(linked), store), 'mrtve duše', 'sr');
      expect(results.map((hit) => hit.title)).toEqual(['Dead Souls']);
    });

    it('puts a book called exactly as typed before those that only have the words', async () => {
      const castles = [
        work('OL1W', 'Mirski zamak', 'A', 1990, 1),
        work('OL2W', 'Zamak', 'B', 1926, 3),
      ];
      const { store } = memoryStore();
      const only = { ...routes, 'openlibrary.org/search.json': { docs: castles } };
      const { results } = await search(deps(fakeFetch(only), store), 'zamak', 'sr');
      expect(results.map((hit) => hit.title)).toEqual(['Zamak', 'Mirski zamak']);
    });

    it('does not ask Wikipedia when Open Library has what the reader means', async () => {
      const calls: string[] = [];
      const { store, titles } = memoryStore();
      await search(deps(fakeFetch(routes, calls), store), 'dune herbert', 'sr');
      expect(calls.some((url) => url.includes('wikipedia'))).toBe(false);
      expect(titles.get('dune herbert')).toBeNull();
      // while the reader still types, too
      await search(deps(fakeFetch(routes, calls), store), 'dun', 'sr');
      expect(calls.some((url) => url.includes('wikipedia'))).toBe(false);
      // one word in the middle of a title is not enough
      const castle = { docs: [work('OL1W', 'Mirski zamak', 'A', 1990, 1)] };
      const only = { ...routes, 'openlibrary.org/search.json': castle };
      await search(deps(fakeFetch(only, calls), store), 'zamak', 'sr');
      expect(calls.some((url) => url.includes('wikipedia'))).toBe(true);
      // nor are several, unless many publishers printed the work
      for (const [editions, asked] of [
        [1, true],
        [90, false],
      ] as const) {
        const farm = work('OL2W', 'Srpska životinjska farma', 'B', 1990, editions);
        const farms = { ...routes, 'openlibrary.org/search.json': { docs: [farm] } };
        const asks: string[] = [];
        await search(deps(fakeFetch(farms, asks), memoryStore().store), 'životinjska farma', 'sr');
        expect(asks.some((url) => url.includes('wikipedia'))).toBe(asked);
      }
    });

    it('knows a stored book that has only the typed title', async () => {
      const book = { id: ID(4), slug: 'zaduzbina', title: 'Zadužbina', authors: ['Isaac Asimov'] };
      const { store } = memoryStore([row(book)]);
      const { results } = await search(deps(fakeFetch(routes), store), 'zadužbina', 'sr');
      expect(results[0]).toMatchObject({ title: 'Foundation', book_id: ID(4), slug: 'zaduzbina' });
    });

    it('asks nothing for further pages', async () => {
      const calls: string[] = [];
      const { store } = memoryStore();
      await search(deps(fakeFetch(routes, calls), store), 'zadužbina', 'sr', 2);
      expect(calls.some((url) => url.includes('wiki'))).toBe(false);
    });

    it('does without Wikidata when it refuses, and remembers nothing', async () => {
      const refusing = {
        ...routes,
        'www.wikidata.org/w/api.php': new Response('', { status: 429 }),
      };
      const { store, titles } = memoryStore();
      const { results } = await search(deps(fakeFetch(refusing), store), 'zadužbina', 'sr');
      expect(results.map((r) => r.title)).toEqual(['Dune']);
      expect(titles.size).toBe(0);
    });
  });
});
