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
