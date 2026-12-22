/**
 * Serbian titles of foreign books. Open Library finds "Zadužbina" only when it knows a Serbian
 * edition called so; Wikidata knows the Serbian names of many books and describes each one as
 * "1951 novel by Isaac Asimov", which is enough to search Open Library again.
 *
 * Wikidata allows about ten quick questions a minute, so the caller remembers every answer.
 */
import { plain, toCyrillic, toLatin } from './normalize.ts';
import { type Fetch, getJson } from './sources.ts';

/** A book under its original (or English) title. */
export interface KnownTitle {
  original_title: string;
  author: string;
}

interface WikidataHit {
  label?: string;
  description?: string;
  match?: { text?: string };
}

const WIKIDATA = 'https://www.wikidata.org/w/api.php';
/** The search waits for this answer, so it must not take long. */
const TIMEOUT_MS = 2500;

const BOOK =
  /\b(novels?|novella|books?|plays?|poems?|poetry|stor(y|ies)|fables?|fairy tales?|tragedy|comedy|epic|trilogy|memoir|essays?)\b/i;
const NOT_BOOK =
  /\b(film|movie|television|tv|series|album|song|opera|ballet|musical|character|game|painting)\b/i;
/** "novel by the Russian author Mikhail Bulgakov, published in 1967" → "Mikhail Bulgakov" */
const BY =
  /\bby\s+(?:[\p{Ll}-]+\s+|\p{Lu}\p{Ll}+\s+(?=(?:writer|author|novelist|playwright|poet)\s))*(\p{Lu}[^,;()]*?)(?=\s+(?:published|first|from|about|that|written|set|in)\b|[,;()]|$)/u;

/** The key a typed title is remembered by: Latin letters, no accents, case or punctuation. */
export const titleKey = (title: string): string => plain(toLatin(title)).slice(0, 200);

/**
 * Asks Wikidata which book a Serbian title names; null when it knows none. Throws when Wikidata
 * did not answer (or refused), so that nothing wrong is remembered.
 */
export async function askWikidata(fetchFn: Fetch, title: string): Promise<KnownTitle | null> {
  const key = titleKey(title);
  if (!key) return null;
  // labels are mostly in Cyrillic (`sr`), some are given in Latin letters (`sr-el`) only
  for (const [language, search] of [
    ['sr', toCyrillic(title)],
    ['sr-el', toLatin(title)],
  ] as const) {
    const url = new URL(WIKIDATA);
    url.search = new URLSearchParams({
      action: 'wbsearchentities',
      format: 'json',
      formatversion: '2',
      type: 'item',
      limit: '10',
      uselang: 'en',
      language,
      search,
    }).toString();
    const data = await getJson<{ search?: WikidataHit[]; error?: { code?: string } }>(
      fetchFn,
      url.toString(),
      TIMEOUT_MS,
    );
    if (data?.error) throw new Error(`Wikidata answered ${data.error.code}`);
    for (const hit of data?.search ?? []) {
      const about = hit.description ?? '';
      if (titleKey(hit.match?.text ?? '') !== key || !BOOK.test(about) || NOT_BOOK.test(about)) {
        continue;
      }
      const author = about.match(BY)?.[1]?.trim();
      if (hit.label && author) return { original_title: hit.label, author };
    }
  }
  return null;
}
