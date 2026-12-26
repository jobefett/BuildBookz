import { expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

test('Serbian home page renders on the server @once', async ({ page }) => {
  await page.goto('/sr/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Pogledaj šta čitaju ljudi oko tebe.',
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr-Latn');

  const html = await (await page.request.get('/sr/')).text();
  expect(html).toContain('Najviše na policama');
  expect(html).toContain('Čitaoci i njihove police');
  expect(html).toContain('bb-cover-wall');
});

test('English home page renders on the server @once', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'See what people around you are reading.',
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('the language switch keeps the page @once', async ({ page }) => {
  await page.goto('/sr/u/boban');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/:4000\/u\/boban$/);
  await expect(page.getByText('reviews').first()).toBeVisible();
  await page.getByRole('link', { name: 'Srpski' }).click();
  await expect(page).toHaveURL(/:4000\/sr\/u\/boban$/);
});

test('the picked language is there the next time, at the address without one @once', async ({
  page,
}) => {
  // a Serbian address that somebody sent is not a choice
  await openHydrated(page, '/sr/books');
  await page.goto('/');
  await expect(page).toHaveURL(/:4000\/$/);

  await openHydrated(page, '/');
  await page.getByRole('link', { name: 'Srpski' }).click();
  await expect(page).toHaveURL(/:4000\/sr\/$/);
  await page.goto('/?from=mail');
  await expect(page).toHaveURL(/:4000\/sr\/\?from=mail$/);
  // an English address that somebody sent stays English
  await page.goto('/books/dune');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await openHydrated(page, '/sr/');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/:4000\/$/);
  await page.goto('/');
  await expect(page).toHaveURL(/:4000\/$/);
});

test('a click on English opens it even before the page has come to life @once', async ({
  request,
}) => {
  const cookie = 'bb-lang=sr';
  const typed = await request.get('/', { headers: { cookie }, maxRedirects: 0 });
  expect([typed.status(), typed.headers()['location']]).toEqual([302, '/sr/']);
  const headers = { cookie, 'sec-fetch-site': 'same-origin' };
  expect((await request.get('/', { headers, maxRedirects: 0 })).status()).toBe(200);
});

test('a guest opens a reader and a book from the shelves in miniature', async ({ page }) => {
  await openHydrated(page, '/sr/');
  const card = page
    .getByRole('region', { name: 'Čitaoci i njihove police' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Boban', exact: true }) });
  const shelf = card.getByRole('list', { name: 'Polica, Boban' });

  // the whole shelf is one stop for the Tab key, the arrows move along it
  await card.getByRole('link', { name: 'Boban', exact: true }).focus();
  await page.keyboard.press('Tab');
  await expect(shelf.getByRole('link').first()).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(shelf.getByRole('link').nth(1)).toBeFocused();
  await expect(shelf.locator('a[tabindex="0"]')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/sr\/books\/[^/]+$/);

  await page.goBack();
  await card.getByRole('link', { name: 'Boban', exact: true }).click();
  await expect(page).toHaveURL(/\/sr\/u\/boban$/);
});

test('a reader sees the latest from their shelf and from friends', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    /^(Dobro jutro|Dobar dan|Dobro veče), Boban\.$/,
  );

  const recent = page.getByRole('region', { name: 'Nedavno na tvojoj polici' });
  await expect(recent.getByRole('link', { name: /Cela biblioteka/ })).toHaveAttribute(
    'href',
    '/sr/library',
  );

  // every line of the feed names the friend and the book, and says when
  const feed = page.getByRole('region', { name: 'Kod prijatelja' });
  const line = feed.getByRole('listitem').first();
  await expect(line).toContainText(/(stavlja na policu|želi|ocenjuje|piše recenziju za) /);
  await expect(line.locator('time')).not.toBeEmpty();
  await line.getByRole('link').first().click();
  await expect(page).toHaveURL(/\/sr\/u\//);
});

test('the database refuses nothing a page asks for @once', async ({ page }) => {
  test.slow();
  // the services show an empty list when a query fails, so a mistake in one is not seen
  const refused: string[] = [];
  const answered: string[] = [];
  page.on('response', (response) => {
    const { pathname, search } = new URL(response.url());
    if (!pathname.startsWith('/rest/v1/')) return;
    answered.push(pathname);
    if (response.status() >= 400) refused.push(`${response.status()} ${pathname}${search}`);
  });

  // moving inside the app, so that the browser asks and not the server
  await signIn(page, 'boban@example.test');
  await expect(page.getByRole('region', { name: 'Kod prijatelja' })).toBeVisible();
  for (const path of [
    '/library',
    '/books',
    '/books/dune',
    '/people',
    '/similar',
    '/similar?tab=books',
    '/stats',
    '/stats?tab=rated',
    '/stats?tab=genres',
    '/friends',
    '/trades',
    '/trades?tab=offers',
    '/trades/mine',
    '/trades/mine?tab=sent',
    '/messages',
    '/u/ana.cita',
    '/search?q=dina',
  ]) {
    const before = answered.length;
    await page.evaluate((url) => {
      history.pushState(null, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `/sr${path}`);
    await expect.poll(() => answered.length, { message: path }).toBeGreaterThan(before);
    await page.waitForLoadState('networkidle');
  }

  expect(answered).toContain('/rest/v1/rpc/friends_books');
  expect(refused).toEqual([]);
});

test('the wall behind the trades is full of different books @once', async ({ page }) => {
  await openHydrated(page, '/sr/trades');
  const titles = await page
    .locator('bb-cover-wall bb-drawn-cover b')
    .evaluateAll((covers) => covers.map((cover) => cover.textContent));
  // offered and wanted ones, filled up from the catalogue when they are few
  expect(new Set(titles).size).toBeGreaterThanOrEqual(12);
});

test('the covers in the background can stand still or go away @once', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  const wall = page.locator('bb-cover-wall');
  await expect(wall).toHaveCount(1);
  const choose = async (name: string) => {
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
    await page.getByText(name, { exact: true }).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await page.keyboard.press('Escape');
  };

  await choose('Mirne');
  await expect(wall).toHaveClass(/still/);
  await choose('Bez njih');
  await expect(wall).toHaveCount(0);

  // the server knows the choice too, so the covers do not flash on the next page
  const html = await (await page.request.get('/sr/books')).text();
  expect(html).not.toContain('<bb-cover-wall');
  await page.goto('/sr/');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(wall).toHaveCount(0);
});
