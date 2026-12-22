import { hashOf } from './hash';

/** What a book needs to be drawn in its own colours (books.cover_c1 / cover_c2). */
export interface ColoredBook {
  id: string;
  cover_c1?: string | null;
  cover_c2?: string | null;
  /** books.drawn: what a cover without a picture is drawn from (see book-drawing.ts). */
  drawn?: unknown;
}

/**
 * Main and accent colour for books without colours of their own (no cover, or the image could
 * not be read). They are colours of a picture, like a cover's, not of the interface.
 */
const PAIRS: readonly [c1: string, c2: string][] = [
  ['#2f4858', '#e9b44c'],
  ['#5c3a21', '#d9a05b'],
  ['#3f6f6a', '#e8d9b0'],
  ['#8f2f3a', '#f0b67f'],
  ['#353043', '#c98bb0'],
  ['#e0d8a8', '#5b5a2a'],
  ['#1f2f57', '#e08a5a'],
  ['#6f4f49', '#f0dccb'],
];
const DARK_INK = '#1b1a18';
const LIGHT_INK = '#fbfaf8';

export interface BookColors {
  /** The board and the spine. */
  c1: string;
  /** The accent: bands, the glow under a lifted book. */
  c2: string;
  /** Dark or light ink, whichever reads better on c1. */
  on: string;
}

export function bookColors(book: ColoredBook): BookColors {
  const [c1, c2] =
    book.cover_c1 && book.cover_c2
      ? [book.cover_c1, book.cover_c2]
      : PAIRS[hashOf(book.id) % PAIRS.length];
  return { c1, c2, on: inkOn(c1) };
}

/** Pages when the catalogue does not know them. */
const SOME_PAGES = 300;

/** A book's thickness as a part of its width. */
export function thickness(pages: number | null | undefined): number {
  return clamp((pages || SOME_PAGES) / 3000, 0.08, 0.19);
}

/** The same colours with the board darkened until words read well on it (WCAG AA). */
export function legibleColors({ c1, c2 }: BookColors): BookColors {
  const board = legible(c1);
  return { c1: board, c2, on: inkOn(board) };
}

/** What lies over a blurred picture, so that light words read on it whatever it shows. */
const SHADE = '#0a0d18';

/** How much of the shade a picture in these colours needs, from 0.35 to 0.7. */
export function shadeOver({ c1, c2 }: BookColors): number {
  for (let part = 0.35; part < 0.7; part += 0.05) {
    const lightest = Math.min(
      contrast(mix(c1, part), LIGHT_INK),
      contrast(mix(c2, part), LIGHT_INK),
    );
    // a picture has lighter places than its two main colours
    if (lightest >= 6) return Math.round(part * 100) / 100;
  }
  return 0.7;
}

const mix = (colour: string, part: number) =>
  hex(channels(colour).map((v, i) => v * (1 - part) + channels(SHADE)[i] * part));

export interface SpineLook extends BookColors {
  /** The two bands: the accent, or the ink where the accent would not show. */
  band: string;
  width: number;
  height: number;
}

/**
 * A book seen from its spine: as wide as it has pages, a little taller or shorter than its
 * neighbours, its colour darkened until the title reads well (WCAG AA).
 */
export function spineLook(book: ColoredBook & { pages?: number | null }): SpineLook {
  const colors = bookColors(book);
  const c1 = legible(colors.c1);
  const on = inkOn(c1);
  return {
    c1,
    c2: colors.c2,
    on,
    band: contrast(c1, colors.c2) >= 1.7 ? colors.c2 : on,
    width: Math.round(clamp((book.pages || SOME_PAGES) / 11, 28, 52)),
    height: 186 + (hashOf(book.id) % 6) * 8,
  };
}

export interface ButtonColors {
  fill: string;
  ink: string;
}

/**
 * The page colour closest to the books in each theme (--bb-bg in styles.css): the darkest of
 * the light palettes and the lightest of the dark ones. The server does not know which theme a
 * device prefers, so both answers go into the page and the styles pick one.
 */
const PAGES = { light: '#f0efec', dark: '#0d1916' };

/**
 * A button in a book's own colour: its accent when that stands out on the page and its words
 * read well on it (WCAG AA), else its main colour, else null (the palette's accent is used).
 */
export function buttonColors(book: ColoredBook): Record<'light' | 'dark', ButtonColors | null> {
  const { c1, c2 } = bookColors(book);
  const on = (page: string) =>
    [c2, c1]
      .map((fill) => ({ fill, ink: inkOn(fill) }))
      .find(({ fill, ink }) => contrast(fill, page) >= 3 && contrast(fill, ink) >= 4.5) ?? null;
  return { light: on(PAGES.light), dark: on(PAGES.dark) };
}

/** WCAG contrast ratio of two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

function inkOn(colour: string): string {
  return contrast(colour, DARK_INK) >= contrast(colour, LIGHT_INK) ? DARK_INK : LIGHT_INK;
}

function legible(colour: string): string {
  let result = colour;
  for (let i = 0; i < 12 && contrast(result, inkOn(result)) < 4.5; i++) {
    result = hex(channels(result).map((v) => v * 0.92));
  }
  return result;
}

function luminance(colour: string): number {
  const [r, g, b] = channels(colour).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const hex = (rgb: number[]) =>
  `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const channels = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
