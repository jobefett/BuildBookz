import type { PrintedEdition, SiteEdition } from '../../core/books/editions';
import { coversOf, fits, languagesOf, outsideRows, printedRow, siteRow } from './edition-rows';

const printed = (id: string, more: Partial<PrintedEdition> = {}): PrintedEdition => ({
  id,
  title: 'Dune',
  language: 'en',
  publisher: 'Ace',
  year: 1987,
  pages: 535,
  isbn13: null,
  cover_url: null,
  ...more,
});
const stored = (id: string, more: Partial<SiteEdition> = {}): SiteEdition => ({
  id,
  slug: id,
  title: 'Dina',
  authors: ['Frank Herbert'],
  cover_url: null,
  cover_c1: null,
  cover_c2: null,
  pages: null,
  genres: [],
  publisher: 'Laguna',
  published_year: 2020,
  isbn13: null,
  language: 'sr',
  external_id: null,
  by_reader: false,
  owner_count: 1,
  ...more,
});
const AUTHORS = ['Frank Herbert'];
const keys = (rows: { key: string }[]) => rows.map(({ key }) => key);

describe('edition rows', () => {
  it('leaves out editions that are on the site, by record or ISBN', () => {
    const site = [
      siteRow(stored('a', { external_id: 'OL1M' })),
      siteRow(stored('b', { isbn13: '9780441172719' })),
    ];
    const list = [
      printed('OL1M'),
      printed('OL2M', { isbn13: '9780441172719' }),
      printed('OL3M', { isbn13: '9780425043769' }),
      printed('OL4M'),
    ];
    const rows = outsideRows(list, site, AUTHORS, { id: null, title: 'Dune' }, 'sr');
    expect(keys(rows)).toEqual(['OL3M', 'OL4M']);
  });

  it('starts with the found edition, then the reader’s language, then the same title', () => {
    const list = [
      printed('OL1M', { title: 'Der Wüstenplanet', language: 'de' }),
      printed('OL2M'),
      printed('OL3M', { title: 'Dina', language: 'sr' }),
      printed('OL4M', { language: 'fr' }),
    ];
    const rows = outsideRows(list, [], AUTHORS, { id: 'OL4M', title: 'Dune' }, 'sr');
    expect(keys(rows)).toEqual(['OL4M', 'OL3M', 'OL2M', 'OL1M']);
  });

  it('lists the languages, the site’s own first, then the most frequent', () => {
    const rows = [
      ...[printed('1'), printed('2'), printed('3', { language: 'de' })],
      ...[printed('4', { language: 'sr' }), printed('5', { language: null })],
    ].map((edition) => printedRow(edition, AUTHORS));
    expect(languagesOf(rows, 'sr')).toEqual([
      { code: 'sr', count: 1 },
      { code: 'en', count: 2 },
      { code: 'de', count: 1 },
    ]);
    expect(languagesOf(rows, 'sr', 1)).toHaveLength(1);
  });

  it('finds an edition by publisher, year, language or part of its ISBN', () => {
    const row = siteRow(stored('a', { publisher: 'Čarobna knjiga', isbn13: '9788677024345' }));
    expect(fits(row, 'carobna 2020', 'srpski')).toBe(true);
    expect(fits(row, 'srpski', 'srpski')).toBe(true);
    expect(fits(row, '978-86-7702', 'srpski')).toBe(true);
    expect(fits(row, 'laguna', 'srpski')).toBe(false);
    expect(fits(row, 'чаробна', 'srpski')).toBe(true);
    expect(fits(row, '  ', null)).toBe(true);
  });

  it('offers every cover once, without the edition that asks', () => {
    const url = (n: number) => `https://covers.openlibrary.org/b/id/${n}-L.jpg`;
    const rows = [
      siteRow(stored('a', { cover_url: url(1), cover_c1: '#102030' })),
      siteRow(stored('b', { cover_url: url(2) })),
      printedRow(printed('OL1M', { cover_url: url(1) }), AUTHORS),
      printedRow(printed('OL2M', { cover_url: url(3) }), AUTHORS),
      printedRow(printed('OL3M'), AUTHORS),
    ];
    expect(coversOf(rows, 'b')).toEqual([
      expect.objectContaining({ of: { book: 'a' }, name: 'Laguna, 2020', cover_c1: '#102030' }),
      expect.objectContaining({ of: { id: 'OL2M' }, name: 'Ace, 1987', url: url(3) }),
    ]);
  });
});
