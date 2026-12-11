import { expect, test } from '@playwright/test';

import { openPage, signIn } from './support';

test('a guest browses the catalogue and a book page', async ({ page }) => {
  await openPage(page, '/sr/books');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Knjige');
  await expect(page.getByRole('link', { name: /Hobit/ })).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Žanrovi' })
    .getByRole('link', { name: 'Za decu' })
    .click();
  await expect(page).toHaveURL(/\/sr\/books\?genre=children$/);
  await expect(page.getByRole('link', { name: /Mali princ/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /1984/ })).toHaveCount(0);

  await openPage(page, '/sr/books/1984');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1984');
  await expect(page.getByText('George Orwell').first()).toBeVisible();
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await expect(page.getByRole('link', { name: /Boban/ })).toBeVisible();

  // writing needs an account: the shelf buttons lead to sign-in and back
  await expect(page.getByRole('link', { name: '+ Dodaj na policu' })).toHaveAttribute(
    'href',
    '/sr/login?next=%2Fbooks%2F1984',
  );
});

test('book pages are rendered on the server, in both languages', async ({ page }) => {
  const sr = await (await page.request.get('/sr/books/dune')).text();
  expect(sr).toContain('Frank Herbert');
  expect(sr).toContain('Ko je ima');
  const en = await (await page.request.get('/en/books/dune')).text();
  expect(en).toContain('Who has it');
  expect(en).toContain('Science fiction');
});

test('an unknown book gets a 404 page', async ({ page }) => {
  const response = await page.goto('/sr/books/no-such-book');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Knjiga nije pronađena');
});

test('a reader adds a book, marks it as read, finds it in the library and removes it', async ({
  page,
  isMobile,
}) => {
  // each project uses its own reader and book, so parallel runs do not share counts
  const { email, slug, title } = isMobile
    ? { email: 'nikolar@example.test', slug: 'martian', title: 'Marsovac' }
    : { email: 'milica@example.test', slug: 'foundation', title: 'Zadužbina' };
  await signIn(page, email);

  await openPage(page, `/sr/books/${slug}`);
  await page.getByRole('button', { name: '+ Dodaj na policu' }).click();
  await expect(page.getByText('Na tvojoj polici ✓')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ko je ima (3)' })).toBeVisible();

  const read = page.getByRole('button', { name: 'Označi kao pročitanu' });
  await read.click();
  await expect(page.getByRole('button', { name: 'Pročitana ✓' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await openPage(page, '/sr/library');
  await page.getByRole('tab', { name: /Pročitano/ }).click();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await page.getByRole('tab', { name: /Želim/ }).click();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);

  await openPage(page, `/sr/books/${slug}`);
  await page.getByRole('button', { name: 'Ukloni', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ukloni' }).click();
  await expect(page.getByRole('button', { name: '+ Dodaj na policu' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ko je ima (2)' })).toBeVisible();
});

test('adding a book searches our own catalogue first', async ({ page, isMobile }) => {
  await signIn(page, isMobile ? 'jelena@example.test' : 'markosf@example.test');
  await openPage(page, '/sr/books/add');
  await page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' }).fill('andric');
  await expect(page).toHaveURL(/\/sr\/books\/add\?q=andric$/);
  await expect(page.getByRole('heading', { name: 'U katalogu' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Na Drini ćuprija/ })).toBeVisible();

  // the ISBN finds the same book
  await page.getByRole('searchbox').fill('9788610039595');
  await expect(page.getByRole('link', { name: /Na Drini ćuprija/ })).toBeVisible();
});
