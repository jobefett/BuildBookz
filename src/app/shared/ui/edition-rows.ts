import type { EditionRef, PrintedEdition, SiteEdition } from '../../core/books/editions';
import { editionName } from '../../core/books/edition-name';
import { looseText, plainText } from '../../core/search/words';
import type { CoverBook } from './book-cover';
import type { Drawn } from './book-drawing';

/** One edition in the list a reader chooses from, stored in the catalogue or not. */
export interface EditionRow {
  key: string;
  /** Its catalogue entry, or null when only Open Library knows it. */
  stored: { id: string; slug: string } | null;
  /** The Open Library record, or null for an edition a reader entered. */
  record: string | null;
  title: string;
  publisher: string | null;
  published_year: number | null;
  language: string | null;
  pages: number | null;
  isbn13: string | null;
  cover: CoverBook;
  owners: number;
  byReader: boolean;
}

export function siteRow(edition: SiteEdition): EditionRow {
  const { id, slug, title, publisher, published_year, language, pages, isbn13 } = edition;
  return {
    ...{ title, publisher, published_year, language, pages, isbn13 },
    key: id,
    stored: { id, slug },
    record: edition.external_id,
    cover: edition,
    owners: edition.owner_count,
    byReader: edition.by_reader,
  };
}

/** `book` is a cover of the same book, for the shade of those without a picture. */
export function printedRow(
  edition: PrintedEdition,
  authors: string[],
  book: string | null = null,
): EditionRow {
  const { id, title, publisher, year, language, pages, isbn13, cover_url } = edition;
  const drawn: Drawn = { publisher, year, cover: book };
  return {
    ...{ title, publisher, published_year: year, language, pages, isbn13 },
    key: id,
    stored: null,
    record: id,
    cover: { id, title, authors, cover_url, cover_c1: null, cover_c2: null, drawn },
    owners: 0,
    byReader: false,
  };
}

/**
 * Open Library's editions that are not on the site, those the reader most likely has first: the
 * edition the search showed, editions in the reader's language, then those with the same title.
 */
export function outsideRows(
  printed: readonly PrintedEdition[],
  site: readonly EditionRow[],
  authors: string[],
  shown: { id: string | null; title: string; cover?: string | null },
  lang: string,
): EditionRow[] {
  const records = new Set(site.map((row) => row.record));
  const isbns = new Set(site.map((row) => row.isbn13).filter(Boolean));
  const title = plainText(shown.title);
  const likely = (row: EditionRow) =>
    (row.record === shown.id ? 4 : 0) +
    (row.language === lang ? 2 : 0) +
    (plainText(row.title) === title ? 1 : 0);
  return printed
    .filter(({ id, isbn13 }) => !records.has(id) && !(isbn13 && isbns.has(isbn13)))
    .map((edition) => printedRow(edition, authors, shown.cover))
    .sort((a, b) => likely(b) - likely(a));
}

/** The cover of an edition, for a described one that has no picture. */
export interface CoverChoice {
  of: EditionRef;
  /** "Ace, 1987" */
  name: string;
  url: string;
  cover_c1: string | null;
  cover_c2: string | null;
}

/** The covers of these editions, each picture once, without the edition that asks. */
export function coversOf(rows: readonly EditionRow[], without: string | null): CoverChoice[] {
  const covers = new Map<string, CoverChoice>();
  for (const { key, stored, cover, ...facts } of rows) {
    const { cover_url: url, cover_c1 = null, cover_c2 = null } = cover;
    if (!url || key === without || covers.has(url)) continue;
    const of = stored ? { book: stored.id } : { id: key };
    covers.set(url, { of, name: editionName(facts), url, cover_c1, cover_c2 });
  }
  return [...covers.values()];
}

/** The languages of a list, the site's own first, then the most frequent, at most `max`. */
export function languagesOf(
  rows: readonly EditionRow[],
  lang: string,
  max = 6,
): { code: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { language } of rows) {
    if (language) counts.set(language, (counts.get(language) ?? 0) + 1);
  }
  return [...counts]
    .map(([code, count]) => ({ code, count }))
    .sort(
      (a, b) =>
        Number(b.code === lang) - Number(a.code === lang) ||
        b.count - a.count ||
        a.code.localeCompare(b.code),
    )
    .slice(0, max);
}

/** Whether an edition fits the typed words (publisher, year, title, language) or digits (ISBN). */
export function fits(row: EditionRow, typed: string, language: string | null): boolean {
  const words = looseText(typed).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const digits = typed.replace(/[\s-]/g, '');
  if (/^\d{5,13}$/.test(digits) && row.isbn13?.includes(digits)) return true;
  const text = looseText(
    [row.title, row.publisher, row.published_year, language].filter(Boolean).join(' '),
  );
  return words.every((word) => text.includes(word));
}
