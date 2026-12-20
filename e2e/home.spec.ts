import { expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

test('Serbian home page renders on the server', async ({ page }) => {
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

test('English home page renders on the server', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'See what people around you are reading.',
  );
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('the language switch keeps the page', async ({ page }) => {
  await page.goto('/sr/u/boban');
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/u\/boban$/);
  await expect(page.getByText('reviews').first()).toBeVisible();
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

test('the covers in the background can stand still or go away', async ({ page }) => {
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
