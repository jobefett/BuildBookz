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

const DESCRIPTION_LENGTH = 900;

/**
 * Open Library descriptions are written in Markdown and often end with sources and lists of other
 * books: only the text before them, without marks, cut at a word.
 */
export function cleanDescription(value: string | null | undefined): string | null {
  const text = (value ?? '')
    .split(
      /\n\s*(?:-{3,}|\*{3,}|_{3,})|\(?\[(?:source|1)\][[(:]|\n\s*(?:contains|also contained in|see also):?/i,
    )[0]
    .replace(/!?\[([^\]]*)\](?:\([^)]*\)|\[[^\]]*\])/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/(\*\*|__|[*_`#>])(?=\S)|(?<=\S)(\*\*|__|[*_`])/g, '');
  const clean = cleanText(text, DESCRIPTION_LENGTH + 1);
  if (!clean || clean.length <= DESCRIPTION_LENGTH) return clean;
  return `${clean.slice(0, DESCRIPTION_LENGTH).replace(/[\s,;:.]+\S*$/, '')}…`;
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

/** MARC codes (Open Library) to ISO 639-1; `scc` and `scr` are old names of Serbian and Croatian. */
const LANGUAGES: Record<string, string> = {
  alb: 'sq',
  ara: 'ar',
  arm: 'hy',
  baq: 'eu',
  bel: 'be',
  ben: 'bn',
  bos: 'bs',
  bul: 'bg',
  cat: 'ca',
  chi: 'zh',
  cze: 'cs',
  dan: 'da',
  dut: 'nl',
  eng: 'en',
  epo: 'eo',
  est: 'et',
  fin: 'fi',
  fre: 'fr',
  geo: 'ka',
  ger: 'de',
  gle: 'ga',
  glg: 'gl',
  gre: 'el',
  heb: 'he',
  hin: 'hi',
  hrv: 'hr',
  hun: 'hu',
  ice: 'is',
  ind: 'id',
  ita: 'it',
  jpn: 'ja',
  kor: 'ko',
  lat: 'la',
  lav: 'lv',
  lit: 'lt',
  mac: 'mk',
  mal: 'ml',
  may: 'ms',
  nor: 'no',
  per: 'fa',
  pol: 'pl',
  por: 'pt',
  rum: 'ro',
  rus: 'ru',
  scc: 'sr',
  scr: 'hr',
  slo: 'sk',
  slv: 'sl',
  spa: 'es',
  srp: 'sr',
  swe: 'sv',
  tam: 'ta',
  tel: 'te',
  tha: 'th',
  tur: 'tr',
  ukr: 'uk',
  urd: 'ur',
  vie: 'vi',
  wel: 'cy',
};

/** "eng" or "/languages/eng" → "en"; a rarer language keeps its code; undetermined → null. */
export function languageCode(value: string | null | undefined): string | null {
  const code = value?.split('/').pop()?.toLowerCase() ?? '';
  if (!/^[a-z]{3}$/.test(code) || ['und', 'mul', 'zxx', 'mis'].includes(code)) return null;
  return LANGUAGES[code] ?? code;
}

/** What publishers call their lines of books; not a series a reader would recognise. */
const IMPRINT =
  /\b(an?|the)\b.*\bbooks?$|\b(spectra|classics?|masterworks|library|editions?|paperbacks?|press|publish\w*|collection|science fiction|fantasy|sf|penguin|vintage|signet|bantam|orbit)\b/i;

/**
 * The series of an edition as its source writes it ("Dune (1)", "Hyperion Cantos"): the first
 * one that is not a publisher's line; null when there is none.
 */
export function cleanSeries(values: readonly (string | null | undefined)[] | undefined) {
  for (const part of (values ?? []).flatMap((value) => value?.split(';') ?? [])) {
    const text = cleanText(part.replace(/\s*--\s*/g, ', ').replace(/[\s,.:]+$/, ''), 200);
    if (text && !IMPRINT.test(text)) return text;
  }
  return null;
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
 * Slugs to try in order: the title, the title with the first author's surname, both with the
 * year, then numbered. Another edition of a stored book is told apart by its year first
 * ("dune-1978"). The caller picks the first one that is still free.
 */
export function slugCandidates(
  title: string,
  authors: readonly string[],
  year: number | null = null,
  edition = false,
): string[] {
  const base = slugify(title) || 'book';
  const surname = slugify(authors[0]?.split(' ').at(-1) ?? '');
  const withAuthor = surname && surname !== base ? `${base}-${surname}` : base;
  const dated = year ? [`${base}-${year}`, `${withAuthor}-${year}`] : [];
  const numbered = Array.from({ length: 19 }, (_, n) => `${withAuthor}-${n + 2}`);
  return [
    ...new Set(
      edition
        ? [base, ...dated, withAuthor, ...numbered]
        : [base, withAuthor, ...dated.slice(1), ...numbered],
    ),
  ];
}

const SERBIAN_CYRILLIC: Record<string, string> = Object.fromEntries([
  ...[...'abvgdđežzijklmnoprstćufhcčš'].map((latin, i) => [
    latin,
    [...'абвгдђежзијклмнопрстћуфхцчш'][i],
  ]),
  ['lj', 'љ'],
  ['nj', 'њ'],
  ['dž', 'џ'],
]);
const SERBIAN_LATIN = Object.fromEntries(
  Object.entries(SERBIAN_CYRILLIC).map(([latin, cyrillic]) => [cyrillic, latin]),
);

/** "Zadužbina" → "задужбина": Serbian titles are mostly written in Cyrillic on Wikidata. */
export function toCyrillic(value: string): string {
  return value.toLowerCase().replace(/lj|nj|dž|./gu, (ch) => SERBIAN_CYRILLIC[ch] ?? ch);
}

/** "Задужбина" → "zadužbina" (lower case). */
export function toLatin(value: string): string {
  return value.toLowerCase().replace(/./gu, (ch) => SERBIAN_LATIN[ch] ?? ch);
}

/** Lower case without accents (đ → d as well) and without punctuation, spaces collapsed. */
export function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * For comparing what a reader types with a title, both folded: Latin letters without accents, and
 * "đ" typed as "dj" or "d" is the same letter.
 */
export const loose = (value: string): string => plain(toLatin(value)).replace(/dj/g, 'd');

/**
 * A typed text in the spellings a source may have it in: as typed, in Latin letters, and with
 * "đ" and "dj" for each other. The other accents need no spelling of their own where a source
 * reads letters without them.
 */
export function spellingsOf(text: string): string[] {
  const latin = /\p{Script=Cyrillic}/u.test(text) ? toLatin(text) : text;
  return [...new Set([text, latin, latin.replace(/dj/gi, 'đ'), latin.replace(/đ/gi, 'dj')])];
}

/**
 * "Title|first author" without the subtitle, accents, punctuation or case: the same book from
 * another edition or source has the same key. Mirrors public.book_match_key() in the database,
 * which decides for stored books; this one only merges search results and compares editions.
 */
export function matchKey(title: string, author: string | null | undefined): string {
  return `${plain(title.split(':')[0] ?? '')}|${plain(author ?? '')}`;
}
