import { expect, test } from '@playwright/test';

import { chooseLater, openHydrated, shelve, signIn } from './support';

test('a guest browses the catalogue and a book page', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Knjige');
  await expect(page.getByRole('link', { name: /Hobit/ })).toBeVisible();

  // one button opens the panel with every genre and its number of books
  await page.getByRole('button', { name: 'Žanr: Svi' }).click();
  await page
    .getByRole('navigation', { name: 'Žanrovi' })
    .getByRole('link', { name: 'Za decu' })
    .click();
  await expect(page).toHaveURL(/\/sr\/books\?genre=children$/);
  await expect(page.getByRole('link', { name: /Mali princ/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /1984/ })).toHaveCount(0);

  // the chosen genre is on the button; × takes it off
  await expect(page.getByRole('button', { name: 'Žanr: Za decu' })).toBeFocused();
  await page.getByRole('link', { name: 'Ukloni žanr Za decu' }).click();
  await expect(page).toHaveURL(/\/sr\/books$/);
  await expect(page.getByRole('button', { name: 'Žanr: Svi' })).toBeFocused();

  await page.goto('/sr/books/1984');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1984');
  await expect(page.getByText('George Orwell').first()).toBeVisible();
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await expect(
    page.getByRole('tabpanel').getByRole('link', { name: 'Boban', exact: true }),
  ).toBeVisible();

  // writing needs an account: the shelf buttons lead to sign-in and back
  await expect(page.getByRole('link', { name: 'Dodaj u biblioteku' })).toHaveAttribute(
    'href',
    '/sr/login?next=%2Fbooks%2F1984',
  );
});

test('the book page leads to the readers who offer the book and to similar books', async ({
  page,
}) => {
  await openHydrated(page, '/sr/books/dune');
  await page.getByRole('button', { name: /nudi za razmenu$/ }).click();
  await expect(page.getByRole('tab', { name: /Ko je ima/ })).toBeFocused();
  await expect(page.getByRole('tabpanel').getByText('nudi za razmenu').first()).toBeVisible();

  const similar = page.getByRole('region', { name: 'Slične knjige' }).getByRole('link').first();
  await similar.click();
  await expect(page).not.toHaveURL(/\/books\/dune$/);
  await expect(page).toHaveURL(/\/sr\/books\/[^/]+$/);
  // and back to the book it started from
  await page.getByRole('link', { name: 'Nazad: Dina' }).click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
});

test('book pages are rendered on the server, in both languages @once', async ({ page }) => {
  const sr = await (await page.request.get('/sr/books/dune')).text();
  expect(sr).toContain('Frank Herbert');
  expect(sr).toContain('Ko je ima');
  const en = await (await page.request.get('/en/books/dune')).text();
  expect(en).toContain('Who has it');
  expect(en).toContain('Science fiction');
});

test('an unknown book gets a 404 page @once', async ({ page }) => {
  const response = await page.goto('/sr/books/no-such-book');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Knjiga nije pronađena');
});

test('a reader adds a book, finds it in the library and removes it', async ({ page, isMobile }) => {
  // each project uses its own reader and book, so parallel runs do not share counts
  const { email, slug, title } = isMobile
    ? { email: 'nikolar@example.test', slug: 'martian', title: 'Marsovac' }
    : { email: 'milica@example.test', slug: 'foundation', title: 'Zadužbina' };
  await signIn(page, email);

  await page.goto(`/sr/books/${slug}`);
  await page.getByRole('button', { name: 'Dodaj u biblioteku' }).click();
  await chooseLater(page);
  await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ko je ima 3' })).toBeVisible();

  // there is no "read" mark any more, neither on the book nor in the library
  await expect(page.getByRole('button', { name: /pročitan/i })).toHaveCount(0);

  await page.goto('/sr/library');
  await expect(page.getByRole('tab', { name: /Pročitano/ })).toHaveCount(0);
  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible();
  await page.getByRole('tab', { name: /Lista želja/ }).click();
  await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveCount(0);

  await page.goto(`/sr/books/${slug}`);
  await page.getByRole('button', { name: 'Ukloni', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ukloni' }).click();
  await expect(page.getByRole('button', { name: 'Dodaj u biblioteku' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ko je ima 2' })).toBeVisible();
});

test('adding a book searches our own catalogue first @once', async ({ page }) => {
  await signIn(page, 'markosf@example.test');
  await openHydrated(page, '/sr/books/add');
  await page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' }).fill('andric');
  await expect(page).toHaveURL(/\/sr\/books\/add\?q=andric$/);
  await expect(page.getByRole('heading', { name: 'Već u katalogu' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Na Drini ćuprija/ })).toBeVisible();

  // the ISBN finds the same book
  await page.getByRole('searchbox').fill('9788610039595');
  await expect(page.getByRole('link', { name: /Na Drini ćuprija/ })).toBeVisible();
});

test('a reader who searched too much is told how long to wait @once', async ({ page }) => {
  let limited = true;
  await page.route('**/functions/v1/lookup-book', (route) =>
    route.fulfill({
      status: limited ? 429 : 200,
      json: limited
        ? { error: 'too_many', edition: null, wait: 230 }
        : { results: [], hasMore: false },
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await signIn(page, 'markosf@example.test');
  await openHydrated(page, '/sr/books/add?q=Dina');
  // what is on the site is still found
  await expect(page.getByRole('heading', { name: 'Već u katalogu' })).toBeVisible();
  const notice = page.getByText('Previše zahteva za kratko vreme. Nastavi za oko 4 min.');
  await expect(notice).toBeVisible();
  await expect(page.getByText('Open Library trenutno ne odgovara.')).toHaveCount(0);

  limited = false;
  await page.getByRole('button', { name: 'Pokušaj ponovo' }).click();
  await expect(notice).toHaveCount(0);
  await expect(page.getByText('Tražili smo i u Open Library.')).toBeVisible();
});

test('a reader shelves several books from "Add a book" without leaving the page', async ({
  page,
  isMobile,
}) => {
  // books no other test counts; each project has its own reader
  await signIn(page, isMobile ? 'nikolar@example.test' : 'markosf@example.test');
  await shelve(page, 'margarita', 'none');
  await shelve(page, 'prince', 'none');

  await openHydrated(page, '/sr/books/add');
  const search = page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' });
  await search.fill('bulgakov');
  // our own catalogue comes first; Open Library may know more books with the same title
  await page
    .getByRole('button', { name: /U biblioteku.*Majstor i Margarita/ })
    .first()
    .click();
  await chooseLater(page);
  await expect(page.getByText('„Majstor i Margarita“ je na tvojoj polici')).toBeVisible();
  await expect(page.getByText(/U biblioteci.*Majstor i Margarita/)).toBeVisible();

  await search.fill('mali princ');
  await page
    .getByRole('button', { name: /Želim.*Mali princ/ })
    .first()
    .click();
  await expect(page.getByText('„Mali princ“ je na listi želja, u bilo kom izdanju.')).toBeVisible();
  await expect(page.getByText(/Želiš.*Mali princ/)).toBeVisible();
  // a wish can still go to the library from here
  await expect(
    page.getByRole('button', { name: /U biblioteku.*Mali princ/ }).first(),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/sr\/books\/add\?q=mali%20princ$/);
  // both stand on the shelf of this visit, the last one first
  const added = page.getByRole('list', { name: 'Dodato sada' }).getByRole('link');
  await expect(added).toHaveText([/^Mali princ/, /^Majstor i Margarita/]);
  await expect(page.getByText('1 knjiga na listi želja')).toBeVisible();

  await page.goto('/sr/library');
  await expect(page.getByRole('link', { name: /Majstor i Margarita/ })).toBeVisible();

  await shelve(page, 'margarita', 'none');
  await shelve(page, 'prince', 'none');
});

test('every catalogue book has the shelf buttons; a guest is sent to sign-in', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  await page.getByRole('button', { name: /U biblioteku.*Hobit/ }).click();
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Fbooks$/);

  // marko_sf owns Dina (no other test moves it), so the catalogue says so
  await signIn(page, 'markosf@example.test');
  await openHydrated(page, '/sr/books');
  await expect(page.getByText(/U biblioteci.*Dina/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Želim.*Dina/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Želim.*Hobit/ })).toBeVisible();
});
