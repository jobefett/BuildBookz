/**
 * The two colours a book gets from its cover image, worked out once, on import:
 *  - c1: the colour that covers most of it (the spine, the board and the drawn cover);
 *  - c2: the accent, a clearly different colour that stands out (the glow and the bands).
 * Pixels are compared in OKLab, where equal distances look equally different.
 */
export interface CoverColors {
  c1: string;
  c2: string;
}

type Lab = [l: number, a: number, b: number];

interface Cluster {
  /** Sum of the pixels' OKLab values; divide by `count` for the colour. */
  sum: Lab;
  count: number;
}

/** Enough pixels for a stable result; a medium cover has about 50 000. */
const SAMPLES = 6000;
/** Colours closer than this belong to one cluster. */
const SAME = 0.1;
/** An accent is at least this far from the main colour ... */
const DISTINCT = 0.2;
/** ... and covers at least this part of the image. */
const MIN_SHARE = 0.012;

/** `rgba` holds four bytes per pixel. Null for an empty or 1×1 "no cover" image. */
export function coverColors(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): CoverColors | null {
  if (width < 8 || height < 8 || rgba.length < width * height * 4) return null;

  const clusters = clustersOf(rgba, width, height);
  const total = clusters.reduce((sum, c) => sum + c.count, 0);
  if (!total) return null;

  const colours = clusters
    .map((c) => ({ lab: scale(c.sum, 1 / c.count), share: c.count / total }))
    .sort((a, b) => b.share - a.share);
  // a board is never quite black or white, so its edges and shading still show
  const [lightness, a, b] = colours[0].lab;
  const main: Lab = [Math.min(0.95, Math.max(0.2, lightness)), a, b];

  let accent: Lab | null = null;
  let best = 0;
  for (const { lab, share } of colours.slice(1)) {
    const difference = distance(lab, main);
    if (share < MIN_SHARE || difference < DISTINCT) continue;
    // a small but vivid colour beats a large dull one; near black gives no light
    const light = Math.min(lab[0], 0.6);
    const score = Math.sqrt(share) * (0.05 + chroma(lab)) * Math.min(difference, 0.5) * light;
    if (score > best) {
      best = score;
      accent = lab;
    }
  }
  // a cover in one colour: a lighter or darker version of it
  accent ??= [main[0] > 0.6 ? main[0] - 0.3 : main[0] + 0.3, main[1], main[2]];
  return { c1: toHex(main), c2: toHex(accent) };
}

function clustersOf(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Cluster[] {
  // scans often have a pale or dark rim: leave out 4 % on every side
  const left = Math.round(width * 0.04);
  const top = Math.round(height * 0.04);
  const step = Math.max(
    1,
    Math.floor(Math.sqrt(((width - 2 * left) * (height - 2 * top)) / SAMPLES)),
  );

  // first a grid of fine bins, then the biggest bins gather their neighbours
  const bins = new Map<string, Cluster>();
  for (let y = top; y < height - top; y += step) {
    for (let x = left; x < width - left; x += step) {
      const i = (y * width + x) * 4;
      const lab = toLab(rgba[i], rgba[i + 1], rgba[i + 2]);
      const key = lab.map((v) => Math.round(v / 0.04)).join();
      const bin = bins.get(key);
      if (bin) {
        add(bin.sum, lab);
        bin.count++;
      } else {
        bins.set(key, { sum: [...lab], count: 1 });
      }
    }
  }
  const clusters: (Cluster & { seed: Lab })[] = [];
  for (const bin of [...bins.values()].sort((a, b) => b.count - a.count)) {
    const lab = scale(bin.sum, 1 / bin.count);
    const near = clusters.find((c) => distance(c.seed, lab) < SAME);
    if (near) {
      add(near.sum, bin.sum);
      near.count += bin.count;
    } else {
      clusters.push({ seed: lab, sum: [...bin.sum], count: bin.count });
    }
  }
  return clusters;
}

function add(target: Lab, value: Lab): void {
  target[0] += value[0];
  target[1] += value[1];
  target[2] += value[2];
}

const scale = (lab: Lab, by: number): Lab => [lab[0] * by, lab[1] * by, lab[2] * by];
const chroma = (lab: Lab) => Math.hypot(lab[1], lab[2]);
const distance = (a: Lab, b: Lab) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// sRGB ↔ OKLab (Björn Ottosson, https://bottosson.github.io/posts/oklab/)
function toLab(red: number, green: number, blue: number): Lab {
  const [r, g, b] = [red, green, blue].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function toHex([lightness, a, b]: Lab): string {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    rgb
      .map((v) => {
        const s = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
        return Math.round(Math.min(1, Math.max(0, s)) * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}

/** An image as raw pixels, four bytes each. */
export interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
}

const TIMEOUT_MS = 4000;
/** Medium covers are 10–30 kB. */
const MAX_BYTES = 1_000_000;

/**
 * Reads the two colours from a book's cover image. Null whenever that does not work (no cover,
 * not a JPEG, a slow or failing server): a book without colours is fine, a failed import is not.
 */
export async function readCoverColors(
  fetchFn: typeof fetch,
  decode: (jpeg: Uint8Array) => Pixels,
  url: string | null,
): Promise<CoverColors | null> {
  if (!url) return null;
  try {
    const response = await fetchFn(url, {
      headers: { 'User-Agent': 'BuildBookz/1.0 (lookup-book)', Accept: 'image/jpeg' },
      redirect: 'follow',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_BYTES) {
      await response.body?.cancel();
      return null;
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > MAX_BYTES || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    const { data, width, height } = decode(bytes);
    return coverColors(data, width, height);
  } catch {
    return null;
  }
}
