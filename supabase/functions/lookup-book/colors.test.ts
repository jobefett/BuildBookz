import { describe, expect, it } from 'vitest';

import { type Pixels, coverColors, readCoverColors } from './colors.ts';

type Rgb = [number, number, number];

/** An image of vertical bands: each colour covers its share of the width. */
function bands(...parts: [colour: Rgb, share: number][]): Pixels {
  const width = 100;
  const height = 150;
  const data = new Uint8Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    let left = x / width;
    const part = parts.find(([, share]) => (left -= share) < -1e-9) ?? parts[parts.length - 1];
    for (let y = 0; y < height; y++) data.set([...part[0], 255], (y * width + x) * 4);
  }
  return { data, width, height };
}
const colorsOf = ({ data, width, height }: Pixels) => coverColors(data, width, height);

const NAVY: Rgb = [22, 43, 77];
const ORANGE: Rgb = [226, 120, 58];
const GREY: Rgb = [128, 128, 128];

describe('coverColors', () => {
  it('takes the largest colour as the main one and the vivid one as the accent', () => {
    expect(colorsOf(bands([NAVY, 0.6], [GREY, 0.25], [ORANGE, 0.15]))).toEqual({
      c1: '#162b4d',
      c2: '#e2783a',
    });
  });

  it('leaves out specks and shades of the main colour', () => {
    const { c2 } = colorsOf(bands([NAVY, 0.7], [[30, 52, 90], 0.29], [ORANGE, 0.01]))!;
    expect(c2).not.toBe('#e2783a');
    expect(c2).not.toBe('#1e345a');
  });

  it('gives a one-colour cover a lighter or darker version of itself', () => {
    const dark = colorsOf(bands([NAVY, 1]))!;
    expect(dark.c1).toBe('#162b4d');
    expect(parseInt(dark.c2.slice(1), 16)).toBeGreaterThan(parseInt(dark.c1.slice(1), 16));
    const light = colorsOf(bands([[230, 220, 200], 1]))!;
    expect(parseInt(light.c2.slice(1), 16)).toBeLessThan(parseInt(light.c1.slice(1), 16));
  });

  it('never makes a board quite black or white', () => {
    expect(colorsOf(bands([[0, 0, 0], 1]))!.c1).not.toBe('#000000');
    expect(colorsOf(bands([[255, 255, 255], 1]))!.c1).not.toBe('#ffffff');
  });

  it('refuses a 1×1 "no cover" image', () => {
    expect(coverColors(new Uint8Array(4), 1, 1)).toBeNull();
  });
});

describe('readCoverColors', () => {
  const decode = () => bands([NAVY, 0.7], [ORANGE, 0.3]);
  const answer = (body: Uint8Array<ArrayBuffer>, init?: ResponseInit) =>
    (async () => new Response(body, init)) as typeof fetch;
  const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
  const URL = 'https://covers.openlibrary.org/b/id/1-M.jpg';

  it('reads a JPEG', async () => {
    expect(await readCoverColors(answer(JPEG), decode, URL)).toEqual({
      c1: '#162b4d',
      c2: '#e2783a',
    });
  });

  it('answers null when the image cannot be used, and never throws', async () => {
    const failing = (async () => {
      throw new Error('offline');
    }) as typeof fetch;
    const broken = () => {
      throw new Error('not a JPEG');
    };
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    expect(await readCoverColors(answer(JPEG), decode, null)).toBeNull();
    expect(await readCoverColors(answer(JPEG, { status: 404 }), decode, URL)).toBeNull();
    expect(await readCoverColors(answer(png), decode, URL)).toBeNull();
    expect(
      await readCoverColors(
        answer(JPEG, { headers: { 'content-length': '9000000' } }),
        decode,
        URL,
      ),
    ).toBeNull();
    expect(await readCoverColors(answer(JPEG), broken, URL)).toBeNull();
    expect(await readCoverColors(failing, decode, URL)).toBeNull();
  });
});
