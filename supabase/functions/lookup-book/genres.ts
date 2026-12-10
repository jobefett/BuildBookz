/**
 * The fixed genre list (same ids as public.book_genres() and src/app/core/books/genre-ids.ts)
 * and the mapping from the free-form subjects of Open Library / Google Books onto it.
 * The list is deliberately general: sub-genres (dystopia, space opera, cozy mystery…) map onto
 * their parent genre instead of getting their own id.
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

const MAX_GENRES = 3;

/** Phrases that mark a genre when a subject contains them (lowercase, accents removed). */
const CONTAINS: [GenreId, string[]][] = [
  [
    'science_fiction',
    [
      'science fiction',
      'science-fiction',
      'sci-fi',
      'cyberpunk',
      'space opera',
      'dystopia',
      'time travel',
    ],
  ],
  ['fantasy', ['fantasy']],
  ['crime', ['crime', 'mystery', 'mysteries', 'detective', 'thriller', 'suspense', 'noir']],
  ['horror', ['horror', 'ghost stories', 'vampires']],
  ['romance', ['romance', 'love stories']],
  ['adventure', ['adventure']],
  ['historical_fiction', ['historical fiction', 'fiction, historical', 'fiction / historical']],
  ['drama', ['drama', 'tragedies', 'comedies (drama)']],
  ['poetry', ['poetry', 'poems', 'poesie']],
  ['humor', ['humor', 'humour', 'humorous', 'satire']],
  ['young_adult', ['young adult']],
  ['children', ['juvenile', "children's", 'childrens', 'fairy tales', 'picture books']],
  ['biography', ['biography', 'autobiography', 'memoir']],
  ['philosophy', ['philosophy']],
  ['psychology', ['psychology']],
  ['self_help', ['self-help', 'self help', 'personal development', 'self-actualization']],
  ['classics', ['classics', 'classic literature']],
];

/** Subjects that mark a genre only as a whole ("History", not "History and criticism"). */
const EXACT: [GenreId, string[]][] = [
  ['history', ['history', 'world history', 'military history', 'historiography']],
  ['science', ['science', 'popular science', 'physics', 'astronomy', 'biology', 'mathematics']],
  ['drama', ['plays']],
  ['fiction', ['fiction', 'novel', 'novels', 'literary fiction', 'fiction, general', 'literature']],
  ['non_fiction', ['nonfiction', 'non-fiction', 'non fiction']],
];

/** Fiction is the fallback for stories: dropped when a more specific one was found. */
const SPECIFIC_FICTION: GenreId[] = [
  'science_fiction',
  'fantasy',
  'crime',
  'horror',
  'romance',
  'adventure',
  'historical_fiction',
  'drama',
  'children',
  'young_adult',
];

/** Non-fiction is the fallback for everything else: dropped when a topic was found. */
const SPECIFIC_NON_FICTION: GenreId[] = [
  'history',
  'biography',
  'philosophy',
  'science',
  'psychology',
  'self_help',
  'humor',
];

/** Maps subjects to at most three genre ids, in the order the subjects name them. */
export function mapGenres(subjects: readonly string[]): GenreId[] {
  const found: GenreId[] = [];
  const add = (genre: GenreId) => {
    if (!found.includes(genre)) found.push(genre);
  };
  for (const raw of subjects) {
    const subject = plain(raw);
    if (!subject) continue;
    for (const [genre, phrases] of CONTAINS) {
      if (phrases.some((p) => subject.includes(p))) add(genre);
    }
    for (const [genre, names] of EXACT) {
      if (names.includes(subject)) add(genre);
    }
    // Google Books categories look like "Fiction / Science Fiction / General"
    if (subject.includes(' / ')) {
      for (const part of subject.split(' / ')) {
        for (const [genre, names] of EXACT) if (names.includes(part)) add(genre);
      }
    }
  }
  const has = (list: GenreId[]) => found.some((g) => list.includes(g));
  const dropped = new Set<GenreId>();
  if (has(SPECIFIC_FICTION)) dropped.add('fiction');
  // novels set in the past also carry the subject "History"; for them it is not a topic
  if (has(SPECIFIC_FICTION) || found.includes('fiction')) dropped.add('history');
  if (has(SPECIFIC_NON_FICTION)) dropped.add('non_fiction');
  // Open Library tags young adult books "Juvenile fiction" as well
  if (found.includes('young_adult')) dropped.add('children');
  return found.filter((g) => !dropped.has(g)).slice(0, MAX_GENRES);
}

/** Lowercase without accents ("Poésie" → "poesie"). */
function plain(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}
