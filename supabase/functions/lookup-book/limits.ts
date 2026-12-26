/**
 * How much one reader may ask of lookup-book, counted in the database (public.take_lookup),
 * because the workers of the function share no memory.
 *
 * The numbers leave room for a reader who enters a whole collection in one go. Even with a title
 * or an ISBN every 15 seconds that is 240 books an hour, and describing an edition by hand takes
 * longer. Not counted: books that are in the catalogue already, putting any book on a shelf, and
 * answers the worker still remembers. `site` holds for all readers together, because nothing
 * stops one person from opening several accounts.
 */

/** search: also a preview and whose an ISBN is; manual: describing or correcting an edition. */
export type Use = 'search' | 'editions' | 'import' | 'manual';

export interface Rule {
  /** The length of the period. */
  seconds: number;
  /** Uses by one reader in it. */
  most: number;
  /** Uses by all readers together in it. */
  site?: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const RULES: Record<Use, readonly Rule[]> = {
  // 30 a minute on average; whoever types slowly starts several searches for one title
  search: [{ seconds: 5 * MINUTE, most: 150 }],
  // asked once for every book that goes on the shelf
  editions: [{ seconds: 10 * MINUTE, most: 150 }],
  import: [
    { seconds: HOUR, most: 300 },
    { seconds: DAY, most: 1000, site: 5000 },
  ],
  manual: [
    { seconds: HOUR, most: 150 },
    { seconds: DAY, most: 500, site: 2000 },
  ],
};

/** These only read: when the counter itself fails, the reader gets the answer all the same. */
const READS: readonly Use[] = ['search', 'editions'];

/**
 * The seconds a reader has to wait before this use, 0 when it is allowed (and counted). `take`
 * asks the database.
 */
export async function secondsToWait(
  take: (kind: Use, rules: readonly Rule[]) => Promise<number>,
  use: Use,
): Promise<number> {
  try {
    return await take(use, RULES[use]);
  } catch (error) {
    if (!READS.includes(use)) throw error;
    console.warn('lookup-book could not count a use', error);
    return 0;
  }
}
