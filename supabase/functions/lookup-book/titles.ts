/**
 * Titles in other languages. Open Library finds "Zadužbina" only when it knows an edition called
 * so. Two sources know more:
 *  - Wikidata has the names of many books in every language and describes each one as "1951 novel
 *    by Isaac Asimov", which is enough to search Open Library again;
 *  - Wikipedia in the languages of the region mentions translated titles in passing, as
 *    "Plamen nad ponorom (A Fire Upon the Deep, 1992)" or "Kim Stanley Robinson, Crveni Mars
 *    1992". Such a mention is only a hint: the caller looks for the book in Open Library.
 *
 * Both are Wikimedia sites. They allow a client that says whose it is about 200 questions a
 * minute (one that does not, 10), so the caller remembers every answer.
 */
import { plain, toCyrillic, toLatin } from './normalize.ts';
import { type Fetch, getJson } from './sources.ts';

/** A book under its original (or English) title. */
export interface KnownTitle {
  original_title: string;
  author: string;
}

/** What a Wikipedia article says next to a title. */
export interface Mention {
  /** The title in brackets next to it. */
  original: string | null;
  year: number | null;
  /** Names that stand before it, the nearest first. */
  names: string[];
}

/** Asks a Wikimedia site; throws when it does not answer or refuses. */
export type AskWikimedia = <T>(host: string, params: Record<string, string>) => Promise<T | null>;

/** The search waits for these answers, so they must not take long. */
const TIMEOUT_MS = 2500;
/** After a refusal without a time to wait. */
const PAUSE_MS = 60_000;

/**
 * Questions to Wikimedia that name the site they come from, as its rules ask. After "too many
 * requests" nothing is asked until the time it gives has passed.
 */
export function wikimedia(fetchFn: Fetch, site: string): AskWikimedia {
  let quietUntil = 0;
  const watched: Fetch = async (input, init) => {
    const response = await fetchFn(input, init);
    if (response.status === 429 || response.status === 503) {
      const seconds = Number(response.headers.get('Retry-After'));
      quietUntil = Date.now() + (seconds > 0 ? seconds * 1000 : PAUSE_MS);
    }
    return response;
  };
  return async <T>(host: string, params: Record<string, string>) => {
    if (Date.now() < quietUntil) throw new Error(`${host} asked us to wait`);
    const url = new URL(`https://${host}/w/api.php`);
    url.search = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
    const data = await getJson<T & { error?: { code?: string } }>(watched, url.toString(), {
      timeout: TIMEOUT_MS,
      agent: `BuildBookz/1.0 (${site})`,
    });
    if (data?.error) throw new Error(`${host} answered ${data.error.code}`);
    return data;
  };
}

/** The key a typed title is remembered by: Latin letters, no accents, case or punctuation. */
export const titleKey = (title: string): string => plain(toLatin(title)).slice(0, 200);

/** The title as a phrase, in both scripts when it can be Serbian. */
function phrases(title: string, scripts: readonly ('latin' | 'cyrillic')[]): string {
  const clean = title.replace(/["\\\s]+/g, ' ').trim();
  const written = scripts.map((script) =>
    script === 'latin' ? toLatin(clean) : toCyrillic(clean),
  );
  return [...new Set(written)].map((text) => `"${text}"`).join(' OR ');
}

// ---------------------------------------------------------------------------
// Wikidata
// ---------------------------------------------------------------------------

const BOOK =
  /\b(novels?|novella|books?|plays?|poems?|poetry|stor(y|ies)|fables?|fairy tales?|tragedy|comedy|epic|trilogy|memoir|essays?)\b/i;
const NOT_BOOK =
  /\b(film|movie|television|tv|album|song|opera|ballet|musical|character|game|painting|teleplay)\b/i;
/** "novel by the Russian author Mikhail Bulgakov, published in 1967" → "Mikhail Bulgakov" */
const BY =
  /\bby\s+(?:[\p{Ll}-]+\s+|\p{Lu}\p{Ll}+\s+(?=(?:writer|author|novelist|playwright|poet)\s))*(\p{Lu}[^,;()]*?)(?=\s+(?:published|first|from|about|that|written|set|in)\b|[,;()]|$)/u;
/** Items that are a literary or written work, a novel, a book, a series of books, a story, a play. */
const WRITTEN = ['Q7725634', 'Q47461344', 'Q8261', 'Q571', 'Q277759', 'Q49084', 'Q149537', 'Q25379']
  .map((kind) => `P31=${kind}`)
  .join('|');
/** How many of the found items are compared by their names. */
const COMPARED = 8;

interface WikidataPage {
  title: string;
  index: number;
  entityterms?: { label?: string[]; description?: string[] };
}
interface WikidataNames {
  entities?: Record<
    string,
    {
      labels?: Record<string, { value: string }>;
      aliases?: Record<string, { value: string }[]>;
    }
  >;
}

/**
 * Asks Wikidata which book a title in any language names; null when it knows none. Throws when
 * Wikidata did not answer (or refused), so that nothing wrong is remembered.
 */
export async function askWikidata(ask: AskWikimedia, title: string): Promise<KnownTitle | null> {
  const key = titleKey(title);
  if (!key) return null;
  const host = 'www.wikidata.org';
  const found = await ask<{ query?: { pages?: WikidataPage[] } }>(host, {
    action: 'query',
    generator: 'search',
    // the names of an item in all languages
    gsrsearch: `${phrases(title, ['latin', 'cyrillic'])} haswbstatement:${WRITTEN}`,
    gsrlimit: '20',
    prop: 'entityterms',
    wbetterms: 'label|description',
    wbetlanguage: 'en',
  });
  const books = (found?.query?.pages ?? [])
    .sort((a, b) => a.index - b.index)
    .flatMap(({ title: id, entityterms }) => {
      const label = entityterms?.label?.[0];
      const about = entityterms?.description?.[0] ?? '';
      const author = about.match(BY)?.[1]?.trim();
      return label && author && BOOK.test(about) && !NOT_BOOK.test(about)
        ? [{ id, original_title: label, author }]
        : [];
    })
    .slice(0, COMPARED);
  if (!books.length) return null;

  // the search also finds longer titles ("Foundation and Empire"): take the one called exactly so
  const names = await ask<WikidataNames>(host, {
    action: 'wbgetentities',
    ids: books.map(({ id }) => id).join('|'),
    props: 'labels|aliases',
  });
  const book = books.find(({ id }) => {
    const { labels = {}, aliases = {} } = names?.entities?.[id] ?? {};
    return [...Object.values(labels), ...Object.values(aliases).flat()].some(
      ({ value }) => titleKey(value) === key,
    );
  });
  return book ? { original_title: book.original_title, author: book.author } : null;
}

// ---------------------------------------------------------------------------
// Wikipedia
// ---------------------------------------------------------------------------

/** The Wikipedias of the region; the first two know most translated titles. */
const EDITIONS = [
  { host: 'sr.wikipedia.org', scripts: ['latin', 'cyrillic'] },
  { host: 'hr.wikipedia.org', scripts: ['latin'] },
  { host: 'sh.wikipedia.org', scripts: ['latin', 'cyrillic'] },
  { host: 'bs.wikipedia.org', scripts: ['latin'] },
] as const;

/**
 * Where the Wikipedias of the region mention a title, two of them at a time (`round` 0 or 1).
 * Mentions with a title in brackets come first.
 */
export async function askWikipedia(
  ask: AskWikimedia,
  title: string,
  round: 0 | 1,
): Promise<Mention[]> {
  const pages = await Promise.all(
    EDITIONS.slice(round * 2, round * 2 + 2).map(({ host, scripts }) =>
      ask<{ query?: { search?: { snippet?: string }[] } }>(host, {
        action: 'query',
        list: 'search',
        srsearch: phrases(title, scripts),
        srlimit: '8',
        srprop: 'snippet',
      }),
    ),
  );
  return pages
    .flatMap((page) => page?.query?.search ?? [])
    .flatMap(({ snippet }) => mentionsIn(snippet ?? '', title))
    .sort((a, b) => Number(!!b.original) - Number(!!a.original));
}

const ENTITIES: Record<string, string> = { quot: '"', amp: '&', lt: '<', gt: '>', nbsp: ' ' };
const WORD = String.raw`[\p{L}\p{N}]`;
/** "engl. ", "orig. The" … in front of a title in brackets */
const LANGUAGE_NOTE =
  /^(?:(?:engl?|njem|nem|franc?|fr|rus|ital?|tal|spa?n?|orig)\.|(?:engleski|originalni?)(?: naslov)?|izvorno)\s*:?\s+/iu;
/** "(roman)", "(film Ridlija Skota)": what the named thing is, not its other name. */
const KIND =
  /^(?:(?:naucno)?fantasticn\p{L}+ )?(?:roman|knjig|prica|pripovet|pripovijet|novel|zbirk|trilogij|serijal|serij|ciklus|film|album|pesm|pjesm|strip|igr|dram|prevod|prijevod|izdanj|pisac|autor)\p{L}*(?:$|[\s,;:])/iu;
/** Two to four words that begin with a capital letter. */
const NAME = /\p{Lu}[\p{L}'’.-]*(?:\s+\p{Lu}[\p{L}'’.-]*){1,3}/gu;

/** Every mention of the title in a piece of an article that says something about it. */
export function mentionsIn(snippet: string, title: string): Mention[] {
  const text = inLatin(
    snippet
      .replace(/<[^>]+>/g, '')
      .replace(/&(?:#0*39|(\w+));/g, (all, name?: string) =>
        name ? (ENTITIES[name] ?? all) : "'",
      ),
  );
  const words = titleKey(title).split(' ').filter(Boolean);
  if (!words.length) return [];
  const phrase = words.join(String.raw`[^\p{L}\p{N}]+`);
  const typed = new Set(words);
  return [...text.matchAll(new RegExp(`(?<!${WORD})${phrase}(?!${WORD})`, 'giu'))].flatMap(
    (match) => {
      const before = text.slice(Math.max(0, match.index - 160), match.index);
      const after = text.slice(match.index + match[0].length, match.index + 160);
      const inBrackets = after.match(/^["'”“»]?\s*\(([^()]{2,120})\)/)?.[1];
      const outside = before.match(/([^,;:.()\n]{2,80}?)\s*\(["'„“«]?$/)?.[1];
      const year = Number(
        after.match(/^["'”“»)]*\s*(?:\((?:[^()]{0,100}?\D)??|,\s*)?(\d{4})(?!\d)/)?.[1],
      );
      const original = titleOf(inBrackets) ?? (/^["'”“»]?\)/.test(after) ? titleOf(outside) : null);
      const names = [...before.matchAll(NAME)]
        .map(([name]) => name)
        .filter(
          (name) =>
            !plain(name)
              .split(' ')
              .some((word) => typed.has(word)),
        )
        .reverse()
        .slice(0, 2);
      return original || (year && names.length) ? [{ original, year: year || null, names }] : [];
    },
  );
}

/** What stands in brackets, without its year; null when it is no title. */
function titleOf(text: string | undefined): string | null {
  const title = (text ?? '')
    .trim()
    .replace(LANGUAGE_NOTE, '')
    .replace(/[\s,;]*\d{4}\.?$/, '')
    .replace(/^["'„“”]+|["'„“”]+$/g, '')
    .trim();
  return /\p{L}{2}/u.test(title) && !KIND.test(title) ? title : null;
}

/** Latin letters without accents; the case stays, because names are found by it. */
function inLatin(text: string): string {
  return text
    .replace(/\p{Script=Cyrillic}/gu, (ch) => {
      const latin = toLatin(ch);
      return ch === ch.toLowerCase() ? latin : latin.replace(/^./u, (c) => c.toUpperCase());
    })
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replaceAll('đ', 'd')
    .replaceAll('Đ', 'D');
}
