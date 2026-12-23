import { type Page, expect, test } from '@playwright/test';

import { chooseLater, openHydrated, shelve, signIn } from './support';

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
  await page.evaluate(() => scrollTo(0, 0));
  await page.getByRole('link', { name: /Nazad: Knjige/ }).click();
  await expect(page).toHaveURL(/\/sr\/books$/);
  // and back to its place in the list
  await expect.poll(() => flights(page)).toHaveLength(2);
  expect((await flights(page))[1]).toEqual([
    '::view-transition-group(bb-book)',
    '::view-transition-group(root)',
  ]);
});

test('going back shows the list as it was left, not a new one', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/library');
  // an order that is not in the address, and a place further down
  const order = page.getByRole('combobox', { name: 'Redosled' });
  await order.selectOption({ label: 'Po naslovu' });
  const list = page.getByRole('main').getByRole('list').last();
  await expect(list.getByRole('link').first()).toHaveAccessibleName(/^1984/);
  const link = list.getByRole('link').last();
  await page.evaluate(() => {
    const row = document.querySelector('main [data-book]');
    Object.assign(window, { row });
    Object.assign(window, { skeletons: 0 });
    // measured at the click, because clicking scrolls the link into view first
    const left = () => Object.assign(window, { place: scrollY });
    addEventListener('click', left, { capture: true });
    new MutationObserver(() => {
      if (document.querySelector('main bb-skeleton')) Object.assign(window, { skeletons: 1 });
    }).observe(document.querySelector('main')!, { childList: true, subtree: true });
  });

  for (const back of ['browser', 'link']) {
    await link.click();
    const place = await page.evaluate(() => (window as unknown as { place: number }).place);
    expect(place).toBeGreaterThan(0);
    await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
    // the book page's own placeholders go first: only the way back is measured
    await expect(page.locator('main bb-skeleton')).toHaveCount(0);
    await page.evaluate(() => Object.assign(window, { skeletons: 0 }));
    if (back === 'browser') await page.goBack();
    else await page.getByRole('link', { name: 'Nazad: Moja biblioteka' }).click();
    await expect(page).toHaveURL(/\/sr\/library$/);
    await expect(page).toHaveTitle(/Moja biblioteka/);
    await expect(order).toHaveValue('title');
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(place);
    // the very same elements, and no placeholder in between
    expect(
      await page.evaluate(() => {
        const left = window as unknown as { row: Element; skeletons: number };
        return [left.row === document.querySelector('main [data-book]'), left.skeletons];
      }),
    ).toEqual([true, 0]);
  }
  // both ways went back, so the library was opened once
  await page.goBack();
  await expect(page).toHaveURL(/\/sr\/?$/);
});

test('on the shelf the book lands as its spine', async ({ page }) => {
  await page
    .context()
    .addCookies([{ name: 'bb-view', value: 'shelf', url: 'http://localhost:4000' }]);
  await watchFlights(page);
  await openHydrated(page, '/sr/books');
  const spine = page.locator('bb-book-shelf a').first();
  // on a touch screen the first tap takes the book out and the second opens it
  await spine.focus();
  await spine.press('Enter');
  await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/sr\/books$/);
  await expect
    .poll(async () => (await flights(page)).at(-1))
    .toContain('::view-transition-group(bb-book)');
});

test('from book to book to book, every cover flies back to where it came from', async ({
  page,
}) => {
  await watchFlights(page);
  await openHydrated(page, '/sr/books');
  const main = page.getByRole('main');
  const similar = page
    .getByRole('region', { name: 'Slične knjige' })
    .locator('a[href*="/books/"]:has(bb-book)');
  const title = page.getByRole('heading', { level: 1 });
  const flew = ['::view-transition-group(bb-book)', '::view-transition-group(root)'];

  await main.locator('bb-book-gallery a[href$="/books/dune"]').first().click();
  await expect(title).toHaveText('Dina');
  const pages = [{ url: page.url(), title: 'Dina' }];
  // the last similar book: on a narrow screen the line of covers has to be scrolled to it
  for (const which of ['last', 'first'] as const) {
    await expect(similar.first()).toBeVisible();
    const link = similar[which]();
    const href = (await link.getAttribute('href'))!;
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
    pages.push({ url: page.url(), title: (await title.textContent())! });
  }
  await expect.poll(() => flights(page)).toHaveLength(3);

  for (const { url, title: name } of pages.slice(0, -1).reverse()) {
    const before = (await flights(page)).length;
    await page.goBack();
    await expect(page).toHaveURL(url);
    await expect(title).toHaveText(name);
    // the title of the tab is the book's again, not only "Knjiga"
    await expect(page).toHaveTitle(`${name} · BuildBookz`);
    await expect.poll(() => flights(page)).toHaveLength(before + 1);
    expect((await flights(page)).at(-1)).toEqual(flew);
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/sr\/books$/);
  await expect.poll(async () => (await flights(page)).at(-1)).toEqual(flew);
  await expect.poll(() => flights(page)).toHaveLength(6);
});

test('from book to book, every page remembers where it was opened from @once', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  const main = page.getByRole('main');
  await main.locator('bb-book-gallery a[href$="/books/dune"]').first().click();
  await expect(page.getByRole('link', { name: 'Nazad: Knjige' })).toBeVisible();
  const first = page.url();
  await main.locator('bb-book-gallery a[href*="/books/"]').first().click();
  await expect(page.getByRole('link', { name: /^Nazad: (?!Knjige)/ })).toBeVisible();
  await page.getByRole('link', { name: /^Nazad:/ }).click();
  await expect(page).toHaveURL(first);
  // the first book was opened from the catalogue, not from the second book
  await page.getByRole('link', { name: 'Nazad: Knjige' }).click();
  await expect(page).toHaveURL(/\/sr\/books$/);
});

test('a kept list knows what the reader did on the book page', async ({ page, isMobile }) => {
  // both projects run at once and change the shelf, so each has its own reader
  await signIn(page, isMobile ? 'nikolar@example.test' : 'boban@example.test');
  await shelve(page, 'solaris', 'none');
  await openHydrated(page, '/sr/search?q=solaris');
  const main = page.getByRole('main');
  await expect(main.getByRole('button', { name: /U biblioteku.*Solaris/ })).toBeVisible();
  await main.locator('a[href="/sr/books/solaris"]').first().click();
  await page.getByRole('button', { name: 'Dodaj u biblioteku' }).first().click();
  await chooseLater(page);
  await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Nazad: Pretraga' }).click();
  await expect(page).toHaveURL(/\/sr\/search\?q=solaris$/);
  await expect(main.getByRole('button', { name: /U biblioteku.*Solaris/ })).toHaveCount(0);
  await shelve(page, 'solaris', 'none');
});

test('the book page shows the clicked book before the database answers @once', async ({ page }) => {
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

test('a reader who changes their mind is not held up @once', async ({ page }) => {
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

test('nothing flies with reduced motion @once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchFlights(page);
  await openHydrated(page, '/sr/books');
  await page.getByRole('list').getByRole('link', { name: /^Dina/ }).first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await expect(page.getByRole('tablist', { name: 'O knjizi' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/sr\/books$/);
  expect(await flights(page)).toEqual([]);
});
