import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { GENRE_IDS as APP_GENRE_IDS } from '../../../src/app/core/books/genre-ids.ts';
import { GENRE_IDS, mapGenres } from './genres.ts';
import {
  cleanAuthors,
  cleanText,
  cleanSeries,
  languageCode,
  matchKey,
  parsePages,
  parseYear,
  slugCandidates,
  slugify,
  toCyrillic,
  toIsbn13,
  toLatin,
} from './normalize.ts';

describe('toIsbn13', () => {
  it('accepts a valid ISBN-13 with hyphens', () => {
    expect(toIsbn13('978-0-441-17271-9')).toBe('9780441172719');
  });
  it('converts a valid ISBN-10, including the X check digit', () => {
    expect(toIsbn13('0441172717')).toBe('9780441172719');
    expect(toIsbn13('080442957X')).toBe('9780804429573');
  });
  it('rejects wrong check digits and other text', () => {
    expect(toIsbn13('9780441172710')).toBeNull();
    expect(toIsbn13('0441172718')).toBeNull();
    expect(toIsbn13('dune')).toBeNull();
    expect(toIsbn13('')).toBeNull();
  });
});

describe('parsing', () => {
  it('finds a plausible year', () => {
    expect(parseYear('c1987')).toBe(1987);
    expect(parseYear('March 3, 2001')).toBe(2001);
    expect(parseYear('2001-03-03')).toBe(2001);
    expect(parseYear(1965)).toBe(1965);
    expect(parseYear('unknown')).toBeNull();
    expect(parseYear(3000)).toBeNull();
  });
  it('keeps only positive page counts', () => {
    expect(parsePages(535)).toBe(535);
    expect(parsePages('412')).toBe(412);
    expect(parsePages(0)).toBeNull();
    expect(parsePages('xii')).toBeNull();
  });
  it('cleans text and authors', () => {
    expect(cleanText('  Na   Drini\nćuprija ', 300)).toBe('Na Drini ćuprija');
    expect(cleanText('   ', 10)).toBeNull();
    expect(cleanText('abcdef', 3)).toBe('abc');
    expect(cleanAuthors(['Ivo Andrić', ' Ivo Andrić ', '', null])).toEqual(['Ivo Andrić']);
    expect(cleanAuthors(['[author not identified]', '[Unknown]', 'Kim Stanley Robinson'])).toEqual([
      'Kim Stanley Robinson',
    ]);
  });
  // the same examples as public.book_match_key() in supabase/tests/10_book_editions.test.sql
  it('builds the title and first author key of a book', () => {
    expect(matchKey('Na Drini ćuprija', 'Ivo Andrić')).toBe('na drini cuprija|ivo andric');
    expect(matchKey('Derviš i smrt', 'Meša Selimović')).toBe('dervis i smrt|mesa selimovic');
    expect(matchKey('Đavoli: roman', 'Đorđe X')).toBe('davoli|dorde x');
    expect(matchKey('Dune: Deluxe Edition', 'Frank  Herbert')).toBe('dune|frank herbert');
    expect(matchKey("Ender's Game", null)).toBe('ender s game|');
  });
  it('turns MARC language codes into ISO ones', () => {
    expect(languageCode('/languages/eng')).toBe('en');
    expect(languageCode('scc')).toBe('sr');
    expect(languageCode('scr')).toBe('hr');
    expect(languageCode('chu')).toBe('chu');
    for (const none of ['und', 'mul', 'English', '', null]) expect(languageCode(none)).toBeNull();
  });
  it("reads a series, but not a publisher's line of books", () => {
    expect(cleanSeries(['Dune (1); Sf Masterworks'])).toBe('Dune (1)');
    expect(cleanSeries(['Dune chronicles -- bk. 1'])).toBe('Dune chronicles, bk. 1');
    expect(cleanSeries(['The Dune Chronicles, Book 1;'])).toBe('The Dune Chronicles, Book 1');
    expect(cleanSeries(['A Bantam spectra book', 'Hyperion Cantos'])).toBe('Hyperion Cantos');
    for (const line of ['An Orbit book', 'Classics of Modern Literature', 'Meulenhoff SF', '']) {
      expect(cleanSeries([line])).toBeNull();
    }
    expect(cleanSeries(undefined)).toBeNull();
  });
  it('writes Serbian in the other script', () => {
    expect(toCyrillic('Zadužbina')).toBe('задужбина');
    expect(toCyrillic('Džordž, Ljubav, Njutn')).toBe('џорџ, љубав, њутн');
    expect(toLatin('Мајстор и Маргарита')).toBe('majstor i margarita');
    expect(toLatin('Љиљана')).toBe('ljiljana');
  });
});

describe('slugs', () => {
  it('transliterates Serbian Latin and Cyrillic', () => {
    expect(slugify('Na Drini ćuprija')).toBe('na-drini-cuprija');
    expect(slugify('На Дрини ћуприја')).toBe('na-drini-cuprija');
    expect(slugify('Đavolji žrtvenik: Šta je?')).toBe('djavolji-zrtvenik-sta-je');
  });
  it('never takes a reserved path and stays short', () => {
    expect(slugify('Add')).toBe('add-book');
    expect(slugify('a'.repeat(100)).length).toBeLessThanOrEqual(60);
    expect(slugify('?!')).toBe('');
  });
  it('offers the title, then the author, then numbers', () => {
    const slugs = slugCandidates('Dune', ['Frank Herbert']);
    expect(slugs.slice(0, 3)).toEqual(['dune', 'dune-herbert', 'dune-herbert-2']);
    expect(slugCandidates('!!!', [])[0]).toBe('book');
    expect(slugCandidates('Dune', ['Frank Herbert'], 1987).slice(0, 3)).toEqual([
      'dune',
      'dune-herbert',
      'dune-herbert-1987',
    ]);
    expect(slugs.every((s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s))).toBe(true);
  });
});

describe('slugs of editions', () => {
  it('tells another edition of a stored book apart by its year', () => {
    expect(slugCandidates('Dune', ['Frank Herbert'], 1978, true).slice(0, 4)).toEqual([
      'dune',
      'dune-1978',
      'dune-herbert-1978',
      'dune-herbert',
    ]);
    const undated = slugCandidates('Dina', ['Frank Herbert'], null, true);
    expect(undated.slice(0, 3)).toEqual(['dina', 'dina-herbert', 'dina-herbert-2']);
    expect(new Set(undated).size).toBe(undated.length);
  });
});

describe('genres', () => {
  it('maps Open Library subjects of Dune', () => {
    expect(
      mapGenres([
        'Dune (Imaginary place)',
        'Fiction',
        'Fiction, science fiction, general',
        'Science fiction',
        'Fantasy fiction',
      ]),
    ).toEqual(['science_fiction', 'fantasy']);
  });
  it('uses fiction only when nothing more specific is known', () => {
    expect(mapGenres(['Fiction', 'Bosnia and Herzegovina'])).toEqual(['fiction']);
    expect(mapGenres(['History and criticism'])).toEqual([]);
  });
  it('reads subjects with a path', () => {
    expect(mapGenres(['Fiction / Science Fiction / General'])).toEqual(['science_fiction']);
    expect(mapGenres(['History'])).toEqual(['history']);
    expect(mapGenres(['Juvenile Fiction'])).toEqual(['children']);
  });
  it('maps sub-genres onto their parent genre', () => {
    expect(mapGenres(['Dystopias', 'Fiction'])).toEqual(['science_fiction']);
    expect(mapGenres(['Time travel -- Fiction'])).toEqual(['science_fiction']);
    expect(mapGenres(['Detective and mystery stories'])).toEqual(['crime']);
  });
  it('recognises the general genres beyond fiction', () => {
    expect(mapGenres(['Fiction, historical', 'Fiction'])).toEqual(['historical_fiction']);
    expect(mapGenres(['Fiction / Historical / General'])).toEqual(['historical_fiction']);
    expect(mapGenres(['History', 'Historical fiction', 'Adventure stories'])).toEqual([
      'historical_fiction',
      'adventure',
    ]);
    expect(mapGenres(['Adventure stories'])).toEqual(['adventure']);
    expect(mapGenres(['English drama', 'Plays'])).toEqual(['drama']);
    expect(mapGenres(['Wit and humor'])).toEqual(['humor']);
    expect(mapGenres(['Psychology', 'Nonfiction'])).toEqual(['psychology']);
    expect(mapGenres(['Self-Help / Personal Growth / General'])).toEqual(['self_help']);
  });
  it('uses non-fiction only when no topic is known', () => {
    expect(mapGenres(['Nonfiction'])).toEqual(['non_fiction']);
    expect(mapGenres(['Biography & Autobiography', 'Non-fiction'])).toEqual(['biography']);
  });
  it('prefers young adult over children for teenage books', () => {
    expect(mapGenres(['Juvenile fiction', 'Young adult fiction', 'Fantasy'])).toEqual([
      'young_adult',
      'fantasy',
    ]);
    expect(mapGenres(['Juvenile fiction'])).toEqual(['children']);
  });
  it('keeps at most three', () => {
    expect(mapGenres(['Horror', 'Romance', 'Poetry', 'Philosophy']).length).toBe(3);
  });
  it('uses the same ids as the app and the database', () => {
    expect([...GENRE_IDS]).toEqual([...APP_GENRE_IDS]);
    const migration = readFileSync(
      new URL('../../migrations/20261210001512_catalogue_genres.sql', import.meta.url),
      'utf8',
    );
    const list = migration.match(/select array\[([\s\S]*?)\]::text\[\]/)?.[1] ?? '';
    expect([...list.matchAll(/'([a-z_]+)'/g)].map((m) => m[1])).toEqual([...GENRE_IDS]);
  });
});
