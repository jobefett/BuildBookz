import { type Page, expect, test } from '@playwright/test';

import { LOOKS, openHydrated, putOn, signIn } from './support';

/**
 * Words that lie over covers: the wall behind a page's header and the light of a book page.
 * axe cannot judge them (it skips words over pictures), so the page is photographed with these
 * words made transparent, and each word's colour is compared with the pixels it lies on.
 */
const WORDS = [
  '.hero :is(h1, p)',
  'bb-page-head :is(h1, p, p a, dt, dd)',
  '.top :is(h1, .back, .authors, .quiet, small, .score > a, .mine button, .state, .who > *)',
].join(', ');

interface Word {
  text: string;
  colour: number[];
  needs: number;
  box: [number, number, number, number];
}

/** A page fades in when it opens; a photo taken meanwhile shows everything half transparent. */
async function standsStill(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const passing = document
      .getAnimations()
      // neither the drifting wall (endless) nor the tabs' edges (they follow scrolling)
      .filter(
        ({ timeline, playState, effect }) =>
          timeline === document.timeline &&
          playState === 'running' &&
          effect?.getComputedTiming().endTime !== Infinity,
      );
    await Promise.allSettled(passing.map((animation) => animation.finished));
  });
}

/** What `faintWords` hides for its photograph. */
async function prepare(page: Page): Promise<void> {
  await page.addStyleTag({
    content: `.no-words :is(${WORDS}), .no-words :is(${WORDS}) * { color: transparent !important; text-decoration: none !important; transition: none !important }
      .no-words :is(.top bb-stars, svg, app-dock, nav[aria-label="Brza navigacija"]) { visibility: hidden !important }`,
  });
}

async function faintWords(page: Page): Promise<string[]> {
  const words = await page.evaluate((selector) => {
    const context = document.createElement('canvas').getContext('2d')!;
    const rgb = (value: string) => {
      context.fillStyle = value;
      context.fillRect(0, 0, 1, 1);
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    return [...document.querySelectorAll(selector)].flatMap((element): Word[] => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { x, y, width, height } = range.getBoundingClientRect();
      const onScreen = x >= 0 && y >= 0 && y + height <= innerHeight && width > 2;
      if (!onScreen || !element.textContent?.trim() || element.matches('.faces')) return [];
      // the drawn cover's own words lie under the real cover
      if (element.closest('bb-book-cover')?.querySelector('img')) return [];
      const style = getComputedStyle(element);
      return [
        {
          text: element.textContent.trim().slice(0, 40),
          colour: rgb(style.color),
          needs: parseFloat(style.fontSize) >= 24 ? 3 : 4.5,
          box: [x, y, width, height],
        },
      ];
    });
  }, WORDS);
  expect(words.length).toBeGreaterThan(1);

  await page.evaluate(() => document.documentElement.classList.add('no-words'));
  await page.waitForFunction(
    (selector) =>
      [...document.querySelectorAll(selector)].every(
        (element) => getComputedStyle(element).color === 'rgba(0, 0, 0, 0)',
      ),
    WORDS,
  );
  // one pixel for each of the page's: a phone has seven, which take longer and tell no more
  const photo = (await page.screenshot({ scale: 'css' })).toString('base64');
  await page.evaluate(() => document.documentElement.classList.remove('no-words'));

  return page.evaluate(
    async ({ words, photo }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${photo}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      context.drawImage(image, 0, 0);
      const scale = image.width / innerWidth;
      const channel = (value: number) => {
        const v = value / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      };
      const light = (r: number, g: number, b: number) =>
        0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

      return words.flatMap(({ text, colour, needs, box }) => {
        const [x, y, width, height] = box.map((side) => Math.max(1, Math.round(side * scale)));
        const { data } = context.getImageData(x, y, width, height);
        const ink = light(colour[0], colour[1], colour[2]);
        const ratios: number[] = [];
        for (let i = 0; i < data.length; i += 4 * 5) {
          const paper = light(data[i], data[i + 1], data[i + 2]);
          ratios.push((Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05));
        }
        // a few stray pixels (the edge of a cover) do not make a word unreadable
        const worst = ratios.sort((a, b) => a - b)[Math.floor(ratios.length * 0.02)];
        return worst < needs ? [`"${text}" ${worst.toFixed(2)}, needs ${needs}`] : [];
      });
    },
    { words, photo },
  );
}

// photographs keep the processor busy: one at a time, next to the other tests
test.describe.configure({ mode: 'default' });

async function expectReadable(page: Page, path: string): Promise<void> {
  await openHydrated(page, path);
  await page.waitForFunction(() =>
    // covers further down or to the side load only when the reader scrolls to them
    [...document.images].every((image) => {
      const { top, bottom, left, right } = image.getBoundingClientRect();
      const away = bottom < 0 || top > innerHeight || right < 0 || left > innerWidth;
      return image.complete || away;
    }),
  );
  await prepare(page);
  // a page is opened once; its look changes in place
  for (const look of LOOKS) {
    await putOn(page, look);
    await standsStill(page);
    expect.soft(await faintWords(page), `${path}, ${look.tone} ${look.theme}`).toEqual([]);
  }
}

test('words over covers are readable for a guest', async ({ page }) => {
  // half a dozen pages, six photographs of each
  test.slow();
  for (const path of [
    '/sr/',
    '/sr/books',
    '/sr/u/boban',
    '/sr/books/dune',
    '/sr/trades',
    '/sr/people',
    '/sr/stats',
  ]) {
    await expectReadable(page, path);
  }
});

test('words over covers are readable for a reader', async ({ page }) => {
  test.slow();
  await signIn(page, 'boban@example.test');
  for (const path of [
    '/sr/',
    '/sr/library',
    '/sr/books/solaris',
    '/sr/trades',
    '/sr/trades/mine',
    '/sr/similar',
    '/sr/friends',
  ]) {
    await expectReadable(page, path);
  }
});
