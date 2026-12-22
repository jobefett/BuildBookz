import type { PrintedEdition, SiteEdition } from '../../core/books/editions';
import { plainText } from '../../core/search/words';
import type { CoverBook } from './book-cover';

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

export function printedRow(edition: PrintedEdition, authors: string[]): EditionRow {
  const { id, title, publisher, year, language, pages, isbn13, cover_url } = edition;
  return {
    ...{ title, publisher, published_year: year, language, pages, isbn13 },
    key: id,
    stored: null,
    record: id,
    cover: { id, title, authors, cover_url, cover_c1: null, cover_c2: null },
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
  shown: { id: string | null; title: string },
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
    .map((edition) => printedRow(edition, authors))
    .sort((a, b) => likely(b) - likely(a));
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
  const words = plainText(typed).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const digits = typed.replace(/[\s-]/g, '');
  if (/^\d{5,13}$/.test(digits) && row.isbn13?.includes(digits)) return true;
  const text = plainText(
    [row.title, row.publisher, row.published_year, language].filter(Boolean).join(' '),
  );
  return words.every((word) => text.includes(word));
}
