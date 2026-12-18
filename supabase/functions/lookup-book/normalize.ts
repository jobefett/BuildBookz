/** Pure helpers that turn messy catalogue data into values the books table accepts. */

const ISBN_CHARS = /[\s-]/g;

/** "978-0-441-17271-9" or an ISBN-10 → a valid ISBN-13, otherwise null. */
export function toIsbn13(value: string | null | undefined): string | null {
  if (!value) return null;
  const raw = value.replace(ISBN_CHARS, '').toUpperCase();
  if (/^\d{13}$/.test(raw)) return isbn13Valid(raw) ? raw : null;
  if (/^\d{9}[\dX]$/.test(raw) && isbn10Valid(raw)) {
    const body = `978${raw.slice(0, 9)}`;
    return body + isbn13CheckDigit(body);
  }
  return null;
}

/** True when the whole query looks like an ISBN (the reader typed or scanned one). */
export function looksLikeIsbn(query: string): boolean {
  return toIsbn13(query) !== null;
}

function isbn13CheckDigit(body12: string): string {
  const sum = [...body12].reduce((acc, d, i) => acc + Number(d) * (i % 2 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}

function isbn13Valid(isbn: string): boolean {
  return isbn13CheckDigit(isbn.slice(0, 12)) === isbn[12];
}

function isbn10Valid(isbn: string): boolean {
  const sum = [...isbn].reduce((acc, ch, i) => acc + (ch === 'X' ? 10 : Number(ch)) * (10 - i), 0);
  return sum % 11 === 0;
}

/** The first valid ISBN-13 in a list of ISBN-10/13 strings. */
export function firstIsbn13(
  values: readonly (string | null | undefined)[] | undefined,
): string | null {
  for (const value of values ?? []) {
    const isbn = toIsbn13(value);
    if (isbn) return isbn;
  }
  return null;
}

/** "c1987", "March 3, 2001", "2001-03-03" → 1987 / 2001; null when there is no plausible year. */
export function parseYear(value: string | number | null | undefined): number | null {
  if (typeof value === 'number')
    return Number.isInteger(value) && value > 0 && value <= 2100 ? value : null;
  const match = value?.match(/(?<!\d)(\d{4})(?!\d)/);
  if (!match) return null;
  const year = Number(match[1]);
  return year > 0 && year <= 2100 ? year : null;
}

/** Positive whole number of pages or null. */
export function parsePages(value: unknown): number | null {
  const pages = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(pages) && pages > 0 && pages < 100_000 ? pages : null;
}

/** Trims, collapses whitespace and cuts to a maximum length; empty → null. */
export function cleanText(value: string | null | undefined, max: number): string | null {
  const text = value?.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? text.slice(0, max).trimEnd() : text;
}

/**
 * Distinct, trimmed author names (at most 10). Library placeholders in brackets, such as
 * "[author not identified]" or "[Unknown]", are not names and are dropped.
 */
export function cleanAuthors(values: readonly (string | null | undefined)[] | undefined): string[] {
  const out: string[] = [];
  for (const value of values ?? []) {
    const name = cleanText(value, 200);
    if (name && !/^\[.*\]$/.test(name) && !out.includes(name)) out.push(name);
    if (out.length === 10) break;
  }
  return out;
}

/** Only https covers reach the database (Google still hands out http thumbnails). */
export function httpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.replace(/^http:\/\//, 'https://'));
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'dj',
  е: 'e',
  ё: 'e',
  ж: 'z',
  з: 'z',
  и: 'i',
  й: 'j',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'c',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
  щ: 'sc',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'ju',
  я: 'ja',
  є: 'je',
  і: 'i',
  ї: 'ji',
  ґ: 'g',
};
const LATIN_EXTRA: Record<string, string> = { đ: 'dj', ß: 'ss', æ: 'ae', ø: 'o', œ: 'oe', ł: 'l' };

/** Paths the app uses under /books, which a book slug must never take. */
const RESERVED_SLUGS = new Set(['add', 'new', 'search']);

/** "Na Drini ćuprija" / "На Дрини ћуприја" → "na-drini-cuprija" (max 60 characters). */
export function slugify(value: string): string {
  const latin = [...value.toLowerCase()]
    .map((ch) => CYRILLIC[ch] ?? LATIN_EXTRA[ch] ?? ch)
    .join('')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const slug = latin
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return RESERVED_SLUGS.has(slug) ? `${slug}-book` : slug;
}

/**
 * Slugs to try in order: the title, the title with the first author's surname, then numbered.
 * The caller picks the first one that is still free.
 */
export function slugCandidates(title: string, authors: readonly string[]): string[] {
  const base = slugify(title) || 'book';
  const surname = slugify(authors[0]?.split(' ').at(-1) ?? '');
  const withAuthor = surname ? `${base}-${surname}` : null;
  const out = [base];
  if (withAuthor && withAuthor !== base) out.push(withAuthor);
  const numbered = withAuthor ?? base;
  for (let n = 2; n <= 20; n++) out.push(`${numbered}-${n}`);
  return out;
}

/** Lower case without accents (đ → d as well) and without punctuation, spaces collapsed. */
function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * "Title|first author" without the subtitle, accents, punctuation or case: the same book from
 * another edition or source has the same key. Mirrors public.book_match_key() in the database,
 * which decides for stored books; this one only merges search results.
 */
export function matchKey(title: string, author: string | null | undefined): string {
  return `${plain(title.split(':')[0] ?? '')}|${plain(author ?? '')}`;
}
