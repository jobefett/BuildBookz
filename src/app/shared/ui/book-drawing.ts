import { editionLine } from '../../core/books/edition-name';
import type { ColoredBook } from './book-colors';
import { hashOf } from './hash';

/** What a cover without a picture is drawn from, next to its title, author and colours. */
export interface Drawing {
  /** "Laguna, 2011": which edition this is, or null when it says neither. */
  edition: string | null;
  /** A picture of another edition of the book, or null. */
  other: string | null;
  /**
   * The reader chose that picture for their edition: it shows, visibly cut by the book's own
   * title. Otherwise it only lends its colours, blurred.
   */
  cut: boolean;
  /** Without any picture: a drawing for the book's genre. */
  motif: Motif;
  /** Every other book has its motif the other way round. */
  flipped: boolean;
}

/** Paths in a box of 100 × 150, drawn in the accent colour: outlines and filled shapes. */
interface Motif {
  lines: string;
  solid?: string;
}

/** books.drawn */
export interface Drawn {
  publisher?: string | null;
  year?: number | null;
  genres?: string[];
  cover?: string | null;
  cut?: boolean;
}

/** Null for a book with a picture of its own: its drawn cover only shows while that loads. */
export function drawingOf(book: ColoredBook & { cover_url: string | null }): Drawing | null {
  if (book.cover_url) return null;
  const { publisher = null, year = null, genres = [], cover = null, cut } = drawn(book.drawn);
  return {
    edition: editionLine({ publisher, published_year: year }),
    other: cover,
    cut: !!cover && !!cut,
    motif: MOTIFS[motifOf(genres)],
    flipped: hashOf(book.id) % 2 === 1,
  };
}

function drawn(value: unknown): Drawn {
  return value && typeof value === 'object' ? (value as Drawn) : {};
}

const ring = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const MOTIFS = {
  orbits: {
    lines: ring(72, 92, 16) + ring(72, 92, 30) + ring(72, 92, 46) + ring(72, 92, 64),
    solid: ring(72, 92, 8) + ring(46, 77, 3) + ring(94, 53, 2),
  },
  peaks: {
    lines: 'M-6 116 24 74l14 19 24-37 22 34 10-13 18 27M-6 128l26-24 18 14 26-24 20 20 26-17',
    solid: ring(28, 56, 6),
  },
  slash: { lines: '', solid: 'M-10 118 110 58v9L-10 127zM-10 134 110 74v3L-10 137z' },
  eye: {
    lines: `M8 84q42-38 84 0q-42 38-84 0z${ring(50, 84, 15)}`,
    solid: ring(50, 84, 6),
  },
  arches: {
    lines:
      'M30 150V86a20 20 0 0 1 40 0v64M38 150V88a12 12 0 0 1 24 0v62M70 150V86a20 20 0 0 1 40 0v64M78 150V88a12 12 0 0 1 24 0v62M-10 150V86a20 20 0 0 1 40 0v64M-2 150V88a12 12 0 0 1 24 0v62',
  },
  waves: {
    lines:
      'M-10 66q15-14 30 0t30 0 30 0 30 0M-10 78q15-14 30 0t30 0 30 0 30 0M-10 90q15-14 30 0t30 0 30 0 30 0M-10 102q15-14 30 0t30 0 30 0 30 0',
  },
  braid: {
    lines: 'M-10 84q30-46 60 0t60 0M-10 84q30 46 60 0t60 0M-10 84q30-26 60 0t60 0',
  },
  drapes: {
    lines:
      'M10 0c8 50-9 95 0 150M24 0c8 50-9 95 0 150M38 0c8 50-9 95 0 150M52 0c8 50-9 95 0 150M66 0c8 50-9 95 0 150M80 0c8 50-9 95 0 150M94 0c8 50-9 95 0 150',
  },
  balloons: {
    lines: ring(30, 72, 14) + ring(78, 96, 10) + ring(54, 100, 5),
    solid: ring(62, 66, 9) + ring(34, 98, 6) + ring(86, 70, 4) + ring(14, 92, 3),
  },
  atom: {
    lines:
      'M18 82a32 11 0 1 0 64 0a32 11 0 1 0-64 0zM34 54.3a32 11 60 1 0 32 55.4a32 11 60 1 0-32-55.4zM66 54.3a32 11 120 1 0-32 55.4a32 11 120 1 0 32-55.4z',
    solid: ring(50, 82, 4),
  },
  maze: {
    lines: 'M50 50a32 32 0 1 1-20 7M50 60a22 22 0 1 0 14 5M50 70a12 12 0 1 1-7 2.3',
    solid: ring(50, 82, 3),
  },
  sunrise: {
    lines: 'M-10 104h120M50 72V58M27 80 18 69M73 80l9-11M20 96l-12-6M80 96l12-6',
    solid: 'M28 104a22 22 0 0 1 44 0z',
  },
  page: { lines: 'M18 66h64M18 76h64M18 86h46M18 96h58M18 106h30' },
  horizon: { lines: `${ring(50, 76, 20)}M8 92h84M18 100h64M28 108h44` },
} satisfies Record<string, Motif>;

const BY_GENRE: Readonly<Record<string, keyof typeof MOTIFS>> = {
  science_fiction: 'orbits',
  fantasy: 'peaks',
  adventure: 'peaks',
  crime: 'slash',
  horror: 'eye',
  romance: 'braid',
  poetry: 'waves',
  historical_fiction: 'arches',
  history: 'arches',
  drama: 'drapes',
  humor: 'balloons',
  children: 'balloons',
  young_adult: 'balloons',
  science: 'atom',
  philosophy: 'maze',
  psychology: 'maze',
  biography: 'sunrise',
  self_help: 'sunrise',
  // say little about a book: only when it has no other genre
  classics: 'arches',
  non_fiction: 'page',
};
const VAGUE = new Set(['classics', 'non_fiction']);

function motifOf(genres: readonly string[]): keyof typeof MOTIFS {
  const known = genres.filter((genre) => BY_GENRE[genre]);
  const genre = known.find((g) => !VAGUE.has(g)) ?? known[0];
  return (genre && BY_GENRE[genre]) || 'horizon';
}
