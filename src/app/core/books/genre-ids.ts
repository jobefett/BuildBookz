/**
 * The fixed genre ids of the catalogue. Same list as public.book_genres() in the database and
 * GENRE_IDS in supabase/functions/lookup-book/genres.ts (a test keeps the three in sync).
 */
export const GENRE_IDS = [
  'fiction',
  'classics',
  'science_fiction',
  'fantasy',
  'crime',
  'horror',
  'romance',
  'adventure',
  'historical_fiction',
  'drama',
  'poetry',
  'humor',
  'children',
  'young_adult',
  'non_fiction',
  'history',
  'biography',
  'philosophy',
  'science',
  'psychology',
  'self_help',
] as const;

export type GenreId = (typeof GENRE_IDS)[number];

export function isGenreId(value: string): value is GenreId {
  return (GENRE_IDS as readonly string[]).includes(value);
}
