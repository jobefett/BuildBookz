/**
 * Titles in other languages. Open Library finds "Zadužbina" only when it knows an edition called
 * so. Nothing here knows any title by itself; two sources are asked, in this order:
 *  1. Wikidata has the names of works in every language, who wrote them, what a film was made
 *     from, and often the work's id in Open Library: first the exact name (`namedSo`);
 *  2. then a name that differs a little (`namedAlike`): "Klanica pet" and "Klaonica pet",
 *     "Povest" and "Povijest", other small words or another order;
 *  3. Wikipedia in the languages of the region mentions translated titles in passing
 *     (`askWikipedia`), as "Plamen nad ponorom (A Fire Upon the Deep, 1992)". Such a mention is
 *     only a hint: the caller looks for the book in Open Library;
 *  4. and an article that mentions the title is often about its author, whose works Wikidata
 *     knows under related names (`amongWorksBy`). When none of them fits, the author alone is
 *     still worth telling (`writerAmong`).
 *
 * A title typed without accents ("covek praznih saka") gets them back first (`withAccents`): the
 * phrase searches of both sites find words only as they are written.
 *
 * Both are Wikimedia sites. They allow a client that says whose it is about 200 questions a
 * minute (one that does not, 10), so the caller remembers every answer.
 */
import { loose, toCyrillic, toLatin } from './normalize.ts';
import { type Fetch, getJson } from './sources.ts';

/** What was found out about a title. */
export interface KnownTitle {
  /** The original (or English) title; null when only the author is known. */
  original_title: string | null;
  author: string;
  /** The work in Open Library, when the source names it. */
  work: string | null;
}

/** What a Wikipedia article says next to a title. */
export interface Mention {
  /** The title in brackets next to it. */
  original: string | null;
  year: number | null;
  /** Names that stand before it, the nearest first. */
  names: string[];
}

/** What the Wikipedias of the region know about a title. */
export interface Articles {
  mentions: Mention[];
  /** The Wikidata items of the articles that name it, those in more languages first. */
  about: string[];
}

/** Asks a Wikimedia site; throws when it does not answer or refuses. */
export type AskWikimedia = <T>(host: string, params: Record<string, string>) => Promise<T | null>;

/** The search waits for these answers, so they must not take long. */
const TIMEOUT_MS = 2500;
/** After a refusal without a time to wait. */
const PAUSE_MS = 60_000;
/** The search of a Wikimedia site is busy for a moment now and then. */
const BUSY = /too-busy/;
const BUSY_MS = 400;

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
  const ask = async <T>(host: string, params: Record<string, string>, again = true) => {
    if (Date.now() < quietUntil) throw new Error(`${host} asked us to wait`);
    const url = new URL(`https://${host}/w/api.php`);
    url.search = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
    const data = await getJson<T & { error?: { code?: string } }>(watched, url.toString(), {
      timeout: TIMEOUT_MS,
      agent: `BuildBookz/1.0 (${site})`,
    });
    const refused = data?.error?.code ?? (data?.error ? 'an error' : null);
    if (refused && again && BUSY.test(refused)) {
      await new Promise((resolve) => setTimeout(resolve, BUSY_MS));
      return ask<T>(host, params, false);
    }
    if (refused) throw new Error(`${host} answered ${refused}`);
    return data;
  };
  return (host, params) => ask(host, params);
}

/** The key of a title in every spelling: Latin letters, no accents, case or punctuation. */
export const titleKey = (title: string): string => loose(title).slice(0, 200);
/** The key of the title as it was typed, with its accents. */
export const typedKey = (title: string): string => wordsOf(toLatin(title)).join(' ').slice(0, 200);

/** The words of a title, lower case, with their accents. */
const wordsOf = (title: string): string[] =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

type Script = 'latin' | 'cyrillic';
const written = (text: string, script: Script) =>
  script === 'latin' ? toLatin(text) : toCyrillic(text);

/** The title as a phrase, in both scripts when it can be Serbian. */
function phrases(title: string, scripts: readonly Script[]): string {
  const clean = title.replace(/["\\\s]+/g, ' ').trim();
  return [...new Set(scripts.map((script) => `"${written(clean, script)}"`))].join(' OR ');
}

// ---------------------------------------------------------------------------
// Titles typed without accents
// ---------------------------------------------------------------------------

/** What a letter may be when Serbian is typed without accents. */
const MAY_BE: Record<string, string[]> = {
  c: ['c', 'č', 'ć'],
  s: ['s', 'š'],
  z: ['z', 'ž'],
  d: ['d', 'đ'],
  dj: ['dj', 'đ'],
};
/** "d" alone is seldom typed for "đ"; the searches that forgive a letter find it. */
const UNSURE = /[csz]|dj/;
const ACCENTS = /[čćšžđ]/;
const accents = (word: string) => word.match(/[čćšžđ]/g)?.length ?? 0;
/** CirrusSearch takes at most 300 characters. */
const QUERY_LENGTH = 290;

/** Every way a word may be written with accents, those with the fewest first. */
function spellingsOfWord(word: string): string[] {
  let all = [''];
  for (const [letter] of word.matchAll(/dj|./gu)) {
    const next = MAY_BE[letter] ?? [letter];
    all = all.flatMap((start) => next.map((each) => start + each)).slice(0, 200);
  }
  all.sort((a, b) => accents(a) - accents(b));
  while (all.join(' OR ').length > QUERY_LENGTH) all.pop();
  return all;
}

/** Whether the title is typed with accents, or in Cyrillic, which needs none. */
export const isAccented = (title: string): boolean =>
  ACCENTS.test(title.toLowerCase()) || /\p{Script=Cyrillic}/u.test(title);

/** It has articles in both scripts and in every standard of the language. */
const SPELLER = 'sh.wikipedia.org';
/** Words found so far; a title is searched again and again while it is typed. */
const spelledBy = new WeakMap<AskWikimedia, Map<string, string>>();

/** The word as articles write it most often; as typed when none has it. */
async function spelledWord(ask: AskWikimedia, word: string, careful: boolean): Promise<string> {
  const known = spelledBy.get(ask) ?? new Map<string, string>();
  spelledBy.set(ask, known);
  const key = careful ? `${word}!` : word;
  const before = known.get(key);
  if (before) return before;
  const spelled = spellingsOfWord(word);
  const found = await ask<{ query?: { search?: { snippet?: string }[] } }>(SPELLER, {
    action: 'query',
    list: 'search',
    srsearch: spelled.join(' OR '),
    srlimit: '50',
    srprop: 'snippet',
  });
  const times = new Map<string, number>();
  for (const { snippet = '' } of found?.query?.search ?? []) {
    for (const [, match] of snippet.matchAll(/<span class="searchmatch">(.*?)<\/span>/g)) {
      const [form = ''] = wordsOf(toLatin(match));
      // the search also finds accents that are not ours: "Kristó" for "Kristo"
      if (spelled.includes(form)) times.set(form, (times.get(form) ?? 0) + 1);
    }
  }
  const [most = word] = [...times.keys()].sort((a, b) => (times.get(b) ?? 0) - (times.get(a) ?? 0));
  const written = careful && times.has(word) ? word : most;
  known.set(key, written);
  return written;
}

/**
 * The title with the accents it was typed without: "covek praznih saka" → "čovek praznih šaka".
 * Wikipedia finds a phrase only as it is written, so every word that may have lost an accent is
 * looked up in all its spellings. Null when nothing changes.
 */
export async function withAccents(ask: AskWikimedia, title: string): Promise<string | null> {
  const words = wordsOf(title);
  // typed with some accents, the other words are probably right too
  const careful = isAccented(title);
  const written = await Promise.all(
    words.map((word, index) =>
      index < 8 && word.length > 2 && UNSURE.test(word) && !isAccented(word)
        ? spelledWord(ask, word, careful)
        : word,
    ),
  );
  return written.join(' ') === words.join(' ') ? null : written.join(' ');
}

// ---------------------------------------------------------------------------
// Names that differ a little
// ---------------------------------------------------------------------------

/** Words that say something: not "i", "u", "na", "iz"; a number does. */
const says = (word: string) => word.length > 2 || /\d/.test(word);
/** How many letters may differ. */
const slips = (word: string) => (word.length > 5 ? 2 : word.length > 3 ? 1 : 0);
/** "povijest" and "povest", "lijeva" and "leva" are the same word. */
const sound = (word: string) => word.replace(/i?je/g, 'e');

/** How many letters to change to get from one word to the other. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * How well two titles agree, from 0 to 1: the share of the longer one's words that the other
 * has too, small words left out, each perhaps spelled a little differently.
 */
export function likeness(a: string, b: string): number {
  const [left, right] = [a, b].map((title) => titleKey(title).split(' ').filter(says).map(sound));
  if (!left.length || !right.length) return 0;
  const free = [...right];
  let same = 0;
  for (const word of left) {
    const near = free
      .map((other, index) => ({ index, apart: distance(word, other) }))
      .filter(({ apart, index }) => apart <= Math.min(slips(word), slips(free[index])))
      .sort((x, y) => x.apart - y.apart)[0];
    if (!near) continue;
    free.splice(near.index, 1);
    same++;
  }
  return same / Math.max(left.length, right.length);
}

/** The words of a title for a search that forgives as much as `likeness` does. */
const forgiving = (title: string, script: Script): string[] =>
  wordsOf(title)
    .filter(says)
    .map((word) => {
      const letters = slips(word);
      return written(word, script) + (letters && !/\d/.test(word) ? `~${letters}` : '');
    });

// ---------------------------------------------------------------------------
// Wikidata
// ---------------------------------------------------------------------------

const WIKIDATA = 'www.wikidata.org';
/** Items with an author, or made from another work; scholarly articles have authors as well. */
const WORK = 'haswbstatement:P50|P144 -haswbstatement:P31=Q13442814';
const NOT_BOOK =
  /\b(film|movie|television|tv|anime|album|song|opera|ballet|musical|character|game|painting|teleplay|episode)\b/i;
/** Names in these languages are compared; all of Wikidata's would be a very large answer. */
const LANGUAGES =
  'mul|en|sr|sr-ec|sr-el|hr|sh|bs|sl|mk|bg|ru|uk|cs|sk|pl|hu|ro|sq|el|tr|de|fr|es|it|pt|nl|sv|da|nb|fi';
/** A work made from a work made from a book. */
const STEPS = 2;

interface Found {
  title: string;
  index: number;
  entityterms?: { label?: string[]; description?: string[] };
}
interface Claim {
  mainsnak?: { datavalue?: { value?: string | { id?: string } } };
}
interface Entity {
  labels?: Record<string, { value: string }>;
  aliases?: Record<string, { value: string }[]>;
  claims?: Record<string, Claim[]>;
}

/** The works a search finds, books before films and the like, otherwise in the order given. */
async function worksFound(
  ask: AskWikimedia,
  search: string,
  options: Record<string, string> = {},
): Promise<string[]> {
  const found = await ask<{ query?: { pages?: Found[] } }>(WIKIDATA, {
    action: 'query',
    generator: 'search',
    gsrsearch: search,
    gsrlimit: '50',
    prop: 'entityterms',
    wbetterms: 'description',
    wbetlanguage: 'en',
    ...options,
  });
  const other = ({ entityterms }: Found) =>
    Number(NOT_BOOK.test(entityterms?.description?.[0] ?? ''));
  return (found?.query?.pages ?? [])
    .sort((a, b) => other(a) - other(b) || a.index - b.index)
    .map(({ title }) => title);
}

async function entities(
  ask: AskWikimedia,
  ids: string[],
  props: string,
  languages = LANGUAGES,
): Promise<Record<string, Entity>> {
  if (!ids.length) return {};
  const answer = await ask<{ entities?: Record<string, Entity> }>(WIKIDATA, {
    action: 'wbgetentities',
    ids: ids.slice(0, 50).join('|'),
    props,
    languages,
  });
  return answer?.entities ?? {};
}

/** What is added to a name to tell it apart: "Замак (роман)". */
const ADDED = /\s*\([^()]*\)\s*$/;
/** Every name of an item, without such additions. */
const namesOf = ({ labels = {}, aliases = {} }: Entity): string[] =>
  [...Object.values(labels), ...Object.values(aliases).flat()].map(({ value }) =>
    value.replace(ADDED, ''),
  );

/** How many of the items with the right name are looked at closely. */
const CLOSELY = 3;

/**
 * The book one of these items is, or was made from, under its English (or original) title. A
 * translation or an edition stands for its work; a film, a play or a radio drama for the book it
 * was made from. An item that names its work in Open Library comes first: that is a book for sure.
 */
async function bookOfItems(
  ask: AskWikimedia,
  ids: string[],
  steps = STEPS,
): Promise<KnownTitle | null> {
  const looked = ids.slice(0, CLOSELY);
  const items = await entities(ask, looked, 'claims|labels', 'en|mul');
  const books = looked.map((id) => {
    const values = (property: string) =>
      (items[id]?.claims?.[property] ?? []).flatMap(({ mainsnak }) => {
        const value = mainsnak?.datavalue?.value;
        return (typeof value === 'string' ? value : value?.id) ?? [];
      });
    const { en, mul } = items[id]?.labels ?? {};
    return {
      title: (en ?? mul)?.value.replace(ADDED, ''),
      author: values('P50')[0],
      // "edition or translation of"; "based on" for a film, not for a novel with a model
      source: values('P629')[0] ?? (values('P50').length ? undefined : values('P144')[0]),
      work: values('P648').find((value) => /^OL\d+W$/.test(value)) ?? null,
    };
  });
  const book =
    books.find(({ work, author }) => work && author) ??
    books.find(({ author, source }) => source || author);
  if (!book) return null;
  if (!book.work && book.source && steps) return bookOfItems(ask, [book.source], steps - 1);
  if (!book.title || !book.author) return null;
  const { en, mul } =
    (await entities(ask, [book.author], 'labels', 'en|mul'))[book.author]?.labels ?? {};
  const author = (en ?? mul)?.value;
  return author ? { original_title: book.title, author, work: book.work } : null;
}

/** The book whose name agrees with the title this much, the best first. */
async function bestNamed(
  ask: AskWikimedia,
  ids: string[],
  title: string,
  least: number,
): Promise<KnownTitle | null> {
  if (!ids.length) return null;
  const items = await entities(ask, ids, 'labels|aliases');
  const alike = ids
    .slice(0, 50)
    .map((id) => ({
      id,
      like: Math.max(0, ...namesOf(items[id] ?? {}).map((name) => likeness(name, title))),
    }))
    .filter(({ like }) => like >= least)
    .sort((a, b) => b.like - a.like);
  const best = alike.filter(({ like }) => like === alike[0].like).map(({ id }) => id);
  return best.length ? bookOfItems(ask, best) : null;
}

/**
 * The book called exactly so in some language, the best known one of several; null when
 * Wikidata has none. Like everything here it throws when the site did not answer (or refused),
 * so that nothing wrong is remembered.
 */
export async function namedSo(ask: AskWikimedia, title: string): Promise<KnownTitle | null> {
  const key = titleKey(title);
  if (!key) return null;
  const search = `${phrases(title, ['latin', 'cyrillic'])} ${WORK}`;
  const ids = await worksFound(ask, search, { gsrsort: 'incoming_links_desc' });
  const items = await entities(ask, ids, 'labels|aliases');
  const same = ids.filter((id) => namesOf(items[id] ?? {}).some((name) => titleKey(name) === key));
  return same.length ? bookOfItems(ask, same) : null;
}

/** The book whose name in some language differs from the title only a little. */
export async function namedAlike(ask: AskWikimedia, title: string): Promise<KnownTitle | null> {
  const words = forgiving(title, 'latin');
  // one short word is like too many others
  if (!words.length || (words.length === 1 && words[0].length < 7)) return null;
  const found = await Promise.all(
    (['latin', 'cyrillic'] as const).map((script) =>
      worksFound(ask, `${forgiving(title, script).join(' ')} ${WORK}`, { gsrlimit: '20' }),
    ),
  );
  return bestNamed(ask, [...new Set(found.flat())], title, 1);
}

/** A work by one of these authors that is called something like the title. */
export async function amongWorksBy(
  ask: AskWikimedia,
  authors: string[],
  title: string,
): Promise<KnownTitle | null> {
  const words = [...forgiving(title, 'latin'), ...forgiving(title, 'cyrillic')];
  if (!authors.length || !words.length) return null;
  const by = authors.map((id) => `P50=${id}`).join('|');
  const ids = await worksFound(ask, `(${words.join(' OR ')}) haswbstatement:${by}`, {
    gsrlimit: '30',
  });
  return bestNamed(ask, ids, title, 0.6);
}

const WRITER =
  /\b(writer|author|novelist|poet|playwright|dramatist|essayist|philosopher|historian|journalist|screenwriter)\b/i;

/** The first writer among these items, by their name in English. */
export async function writerAmong(ask: AskWikimedia, ids: string[]): Promise<string | null> {
  if (!ids.length) return null;
  const items = await ask<{
    entities?: Record<string, Entity & { descriptions?: Record<string, { value: string }> }>;
  }>(WIKIDATA, {
    action: 'wbgetentities',
    ids: ids.join('|'),
    props: 'labels|descriptions',
    languages: 'en|mul',
  });
  const writer = ids
    .map((id) => items?.entities?.[id])
    .find((item) => WRITER.test(item?.descriptions?.['en']?.value ?? ''));
  return (writer?.labels?.['en'] ?? writer?.labels?.['mul'])?.value ?? null;
}

// ---------------------------------------------------------------------------
// Wikipedia
// ---------------------------------------------------------------------------

/** The Wikipedias of the region, those that know most translated titles first. */
const EDITIONS = [
  { host: 'sr.wikipedia.org', scripts: ['latin', 'cyrillic'] },
  { host: 'sh.wikipedia.org', scripts: ['latin', 'cyrillic'] },
  { host: 'hr.wikipedia.org', scripts: ['latin'] },
  { host: 'bs.wikipedia.org', scripts: ['latin'] },
] as const;

interface WikipediaAnswer {
  query?: {
    pages?: { index: number; title: string; pageprops?: { wikibase_item?: string } }[];
    search?: { title: string; snippet?: string }[];
  };
}

/** Each item once, those that more of the Wikipedias name first. */
function mostNamed(items: string[]): string[] {
  const times = new Map<string, number>();
  for (const item of items) times.set(item, (times.get(item) ?? 0) + 1);
  return [...times.keys()].sort((a, b) => (times.get(b) ?? 0) - (times.get(a) ?? 0));
}

/** Where the Wikipedias of the region name a title. Mentions with a title in brackets come first. */
export async function askWikipedia(ask: AskWikimedia, title: string): Promise<Articles> {
  const pages = await Promise.all(
    EDITIONS.map(({ host, scripts }) => {
      const search = phrases(title, scripts);
      return ask<WikipediaAnswer>(host, {
        action: 'query',
        list: 'search',
        srsearch: search,
        srlimit: '8',
        srprop: 'snippet',
        generator: 'search',
        gsrsearch: search,
        gsrlimit: '8',
        prop: 'pageprops',
        ppprop: 'wikibase_item',
      });
    }),
  );
  const hits = pages.flatMap((page) => page?.query?.search ?? []);
  const about = pages.flatMap((page) => {
    const items = new Map(
      (page?.query?.pages ?? []).map((each) => [each.title, each.pageprops?.wikibase_item]),
    );
    // "Kraj detinjstva" is a title, "kraj detinjstva" only words
    return (page?.query?.search ?? [])
      .filter(({ snippet }) => isNamed(snippet ?? '', title))
      .flatMap((hit) => items.get(hit.title) ?? []);
  });
  return {
    mentions: hits
      .flatMap(({ snippet }) => mentionsIn(snippet ?? '', title))
      .sort((a, b) => Number(!!b.original) - Number(!!a.original)),
    about: mostNamed(about),
  };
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

/** The words of a piece of an article, in Latin letters without accents. */
const textOf = (snippet: string) =>
  inLatin(
    snippet
      .replace(/<[^>]+>/g, '')
      .replace(/&(?:#0*39|(\w+));/g, (all, name?: string) =>
        name ? (ENTITIES[name] ?? all) : "'",
      ),
  );

/** The title in a text without accents, where "đ" is "d" or "dj". */
const phraseOf = (words: string[]) =>
  new RegExp(
    `(?<!${WORD})${words
      .map((word) => word.replace(/d/g, 'dj?'))
      .join(String.raw`[^\p{L}\p{N}]+`)}(?!${WORD})`,
    'giu',
  );

/** Whether the text has the title written as one, with a capital letter. */
function isNamed(snippet: string, title: string): boolean {
  const phrase = phraseOf(titleKey(title).split(' ').filter(Boolean));
  return [...textOf(snippet).matchAll(phrase)].some(([found]) => /^[\p{Lu}\d]/u.test(found));
}

/** Every mention of the title in a piece of an article that says something about it. */
export function mentionsIn(snippet: string, title: string): Mention[] {
  const text = textOf(snippet);
  const words = titleKey(title).split(' ').filter(Boolean);
  if (!words.length) return [];
  const typed = new Set(words);
  return [...text.matchAll(phraseOf(words))].flatMap((match) => {
    const before = text.slice(Math.max(0, match.index - 160), match.index);
    const after = text.slice(match.index + match[0].length, match.index + 160);
    const inBrackets = after.match(/^["'”“»]?\s*\(([^()]{2,120})\)/)?.[1];
    const outside = before.match(/([^,;:.()\n]{2,80}?)\s*\(["'„“«]?$/)?.[1];
    const year = Number(
      after.match(
        /^["'”“»)]*\s*(?:\([^()\d]{2,100}\)\s*)?(?:\((?:[^()]{0,100}?\D)??|,\s*)?(\d{4})(?!\d)/,
      )?.[1],
    );
    const original = titleOf(inBrackets) ?? (/^["'”“»]?\)/.test(after) ? titleOf(outside) : null);
    const names = [...before.matchAll(NAME)]
      .map(([name]) => name)
      .filter(
        (name) =>
          !loose(name)
            .split(' ')
            .some((word) => typed.has(word)),
      )
      .reverse()
      .slice(0, 2);
    return original || (year && names.length) ? [{ original, year: year || null, names }] : [];
  });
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
