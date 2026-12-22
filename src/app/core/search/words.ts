/**
 * Lowercase without accents, like the database's `immutable_unaccent(lower(...))`:
 * "Đorđe Balašević" → "dorde balasevic".
 */
export function plainText(value: string): string {
  return value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * The words of a query, accent-free, letters and digits only, at most `max`. Splitting on
 * everything else also removes characters with a meaning in tsquery or LIKE patterns.
 */
export function searchWords(query: string, max = 6): string[] {
  return plainText(query)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, max);
}

const CYRILLIC = 'абвгдђежзијклљмнњопрстћуфхцчџш';
const LATIN = 'a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š'.split(' ');
/** "Ђорђе" → "đorđe": Serbian Cyrillic in Latin letters (lower case); the rest as it is. */
const toLatin = (value: string): string =>
  value.toLowerCase().replace(/[а-џ]/g, (letter) => LATIN[CYRILLIC.indexOf(letter)] ?? letter);

/**
 * For comparing a typed text with another one, both folded: no accents, and "đ" may be typed as
 * "dj" or in Cyrillic.
 */
export function looseText(value: string): string {
  return plainText(toLatin(value)).replace(/dj/g, 'd');
}

/**
 * The words of a query, each in every spelling the database may have it in (it stores "đ" as
 * "d"): "djordje" → ["djordje", "dorde"].
 */
export function spelledWords(query: string, max = 6): string[][] {
  return query
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, max)
    .map((word) => {
      const latin = toLatin(word);
      const all = [word, latin, latin.replace(/đ/g, 'dj'), latin.replace(/dj/g, 'đ')];
      return [...new Set(all.map(plainText))];
    });
}
