import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

const books = (page: Page) => page.getByRole('main').getByRole('list', { name: 'Knjige' });

test('covers, list or shelf: one choice for the whole site, also in the server page', async ({
  page,
}) => {
  await openHydrated(page, '/sr/books');
  const view = page.getByRole('main').getByRole('group', { name: 'Prikaz knjiga' });
  await expect(view.getByRole('button', { name: 'Korice' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await view.getByRole('button', { name: 'Lista' }).click();
  await expect(view.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'true');
  await expect(books(page).getByRole('listitem').first()).toContainText(/vlasni/);
  // genres are written in the list on a wide screen only, the rating always
  await expect(books(page).getByRole('listitem').first()).toContainText('★');

  // the server already renders the chosen view, on every page with books
  const html = await (await page.request.get('/sr/u/boban')).text();
  expect(html).toContain('<bb-book-rows');
  expect(html).not.toContain('<bb-book-gallery');

  await view.getByRole('button', { name: 'Polica' }).click();
  await page.goto('/sr/u/boban');
  await expect(page.getByRole('button', { name: 'Polica' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('link', { name: 'Dina, Frank Herbert' })).toBeVisible();
});

test('the settings behind the gear change the view too', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  await page.getByRole('radio', { name: 'Polica' }).focus();
  await page.keyboard.press('Space');
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Polica', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('the catalogue is sorted by the address @once', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  await page.getByRole('combobox', { name: 'Redosled' }).selectOption({ label: 'Po naslovu' });
  await expect(page).toHaveURL(/\/sr\/books\?sort=title$/);
  await expect(books(page).getByRole('link').first()).toHaveAccessibleName('1984');

  // a genre keeps the order
  await page.getByRole('button', { name: 'Žanr: Svi' }).click();
  await page
    .getByRole('navigation', { name: 'Žanrovi' })
    .getByRole('link', { name: 'Klasici' })
    .click();
  await expect(page).toHaveURL(/sort=title/);
  await expect(page).toHaveURL(/genre=classics/);

  await page.goto('/sr/books?sort=nonsense');
  await expect(page.getByRole('combobox', { name: 'Redosled' })).toHaveValue('owners');
});

test('the shelf: arrows move along it; a tap takes a book out, the next one opens it', async ({
  page,
  isMobile,
}) => {
  await page
    .context()
    .addCookies([{ name: 'bb-view', value: 'shelf', url: 'http://localhost:4000' }]);
  await openHydrated(page, '/sr/books?sort=title');
  const spines = books(page).getByRole('link');

  if (isMobile) {
    await spines.nth(1).tap();
    await expect(books(page).getByRole('listitem').nth(1)).toHaveClass(/up/);
    await expect(page).toHaveURL(/\/sr\/books\?sort=title$/);
    await spines.nth(1).tap();
  } else {
    await spines.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(spines.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(spines.last()).toBeFocused();
    await page.keyboard.press('Enter');
  }
  await expect(page).toHaveURL(/\/sr\/books\/[a-z0-9-]+$/);
});

test('"Iznenadi me" opens some book of the catalogue @once', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  await page.getByRole('button', { name: 'Iznenadi me' }).click();
  await expect(page).toHaveURL(/\/sr\/books\/[a-z0-9-]+$/);
  await expect(page.getByRole('link', { name: /Knjige/ }).first()).toBeVisible();
});

test('the library: parts of the shelf, sorting and filtering in every view', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/library');
  const shelf = page.getByRole('tabpanel');
  await expect(page.getByRole('tab', { name: /^Polica/ })).toHaveAttribute('aria-selected', 'true');
  await expect(shelf.getByRole('link', { name: 'Dina' })).toBeVisible();
  // a short shelf needs no genre filter
  await expect(page.getByRole('button', { name: /^Žanr/ })).toHaveCount(0);

  await page.getByRole('combobox', { name: 'Redosled' }).selectOption({ label: 'Po piscu' });
  await expect(shelf.getByRole('link').first()).toHaveAccessibleName('Na Drini ćuprija');

  await page.getByRole('searchbox', { name: 'Filtriraj biblioteku' }).fill('herbert');
  await expect(shelf.getByRole('link')).toHaveCount(1);
  await expect(shelf.getByRole('link')).toHaveAccessibleName('Dina');
  await page.getByRole('searchbox', { name: 'Filtriraj biblioteku' }).fill('nema takve');
  await expect(shelf).toHaveText(/Nijedna knjiga ne odgovara filteru/);
  await page.getByRole('searchbox', { name: 'Filtriraj biblioteku' }).fill('');

  await page.getByRole('tab', { name: /^Recenzije/ }).click();
  await expect(shelf.getByRole('figure').first()).toBeVisible();
  await expect(page.getByRole('main').getByRole('group', { name: 'Prikaz knjiga' })).toHaveCount(0);
});
