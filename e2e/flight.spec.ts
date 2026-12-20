import { type Page, expect, test } from '@playwright/test';

import { openHydrated } from './support';

/** Counts the view transitions of a page and what moves in them. */
async function watchFlights(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen: string[][] = [];
    Object.assign(window, { flights: seen });
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (change) => {
      const transition = start(change);
      void transition.ready.then(() =>
        seen.push(
          document
            .getAnimations()
            .map((animation) => (animation.effect as KeyframeEffect).pseudoElement ?? '')
            .filter((name) => name.startsWith('::view-transition-group'))
            .sort(),
        ),
      );
      return transition;
    };
  });
}

const flights = (page: Page) =>
  page.evaluate(() => (window as unknown as { flights: string[][] }).flights);

test('a cover flies from the list to its place on the book page', async ({ page }) => {
  await watchFlights(page);
  await openHydrated(page, '/sr/books');

  const link = page.getByRole('list').getByRole('link', { name: /^Dina/ }).first();
  await link.click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dina');
  await expect
    .poll(() => flights(page))
    .toEqual([['::view-transition-group(bb-book)', '::view-transition-group(root)']]);

  // the page works after the flight, and other pages just open
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await expect(page.getByRole('tab', { name: /Ko je ima/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByRole('link', { name: /Nazad: Knjige/ }).click();
  await expect(page).toHaveURL(/\/sr\/books$/);
  expect(await flights(page)).toHaveLength(1);
});

test('the book page shows the clicked book before the database answers', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  const { promise: held, resolve: answer } = Promise.withResolvers<void>();
  await page.route('**/rest/v1/books?*', async (route) => {
    await held;
    await route.continue();
  });

  await page.getByRole('list').getByRole('link', { name: /^Dina/ }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dina');
  await expect(page.locator('#book-title + p')).toHaveText('Frank Herbert');
  await expect(page.getByRole('tablist', { name: 'O knjizi' })).toHaveCount(0);

  answer();
  await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
});

test('a reader who changes their mind is not held up', async ({ page }) => {
  await watchFlights(page);
  await openHydrated(page, '/sr/books');
  // the code of the next pages is slow
  const { promise: held, resolve: answer } = Promise.withResolvers<void>();
  let waiting = 0;
  await page.route('**/*.js', async (route) => {
    waiting++;
    await held;
    await route.continue();
  });

  await page.getByRole('list').getByRole('link', { name: /^Dina/ }).first().click();
  await expect.poll(() => waiting).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'BuildBookz, početna' }).click();
  answer();
  await expect(page).toHaveURL(/\/sr\/?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Pogledaj šta čitaju/);
  expect(await flights(page)).toEqual([]);
});

test('nothing flies with reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchFlights(page);
  await openHydrated(page, '/sr/books');
  await page.getByRole('list').getByRole('link', { name: /^Dina/ }).first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
  expect(await flights(page)).toEqual([]);
});
