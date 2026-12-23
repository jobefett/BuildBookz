import { expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

test('a guest searches books and readers, without accents', async ({ page }) => {
  await openHydrated(page, '/sr/search');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pretraga');

  // an example fills in the query
  await page.getByRole('button', { name: 'Asimov' }).click();
  await expect(page).toHaveURL(/\/sr\/search\?q=Asimov$/);
  await expect(page.getByRole('link', { name: /Zadužbina/ })).toBeVisible();

  const field = page.getByRole('searchbox', { name: 'Pojam za pretragu' });
  await field.fill('andric');
  await expect(page.getByRole('heading', { name: 'Knjige (1)' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Na Drini ćuprija/ })).toBeVisible();
  // the search goes on beyond our site on "Add a book"
  await expect(
    page.getByRole('link', { name: /^Potraži „andric“ i van našeg sajta/ }),
  ).toHaveAttribute('href', '/sr/books/add?q=andric');

  await field.fill('novi sad');
  // other e2e tests may add readers from Novi Sad meanwhile
  await expect(page.getByRole('heading', { name: /^Čitaoci \(\d+\)$/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ana Petrović/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Milica Jovanović/ })).toBeVisible();

  await field.fill('nema toga');
  await expect(page.getByText('Nema rezultata za „nema toga“.')).toBeVisible();
});

test('the searches take Serbian words however they are typed @once', async ({ page }) => {
  await openHydrated(page, '/sr/search');
  const field = page.getByRole('searchbox', { name: 'Pojam za pretragu' });
  for (const typed of ['Na Drini ćuprija', 'na drini cuprija', 'На Дрини ћуприја']) {
    await field.fill(typed);
    await expect(page.getByRole('heading', { name: 'Knjige (1)' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Na Drini ćuprija', exact: true })).toBeVisible();
    await field.fill('nema toga');
    await expect(page.getByText('Nema rezultata za „nema toga“.')).toBeVisible();
  }

  await openHydrated(page, '/sr/people');
  const readers = page.getByRole('searchbox', { name: 'Filtriraj čitaoce' });
  for (const typed of ['Marković', 'markovic', 'Марковић']) {
    await readers.fill(typed);
    await expect(page.getByRole('link', { name: /Jelena Marković/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Boban/ })).toHaveCount(0);
    await readers.fill('');
    await expect(page.getByRole('link', { name: /Boban/ })).toBeVisible();
  }
});

test('search results are rendered on the server @once', async ({ page }) => {
  const html = await (await page.request.get('/sr/search?q=dina')).text();
  expect(html).toContain('Frank Herbert');
});

test('a guest lists readers and filters them by city', async ({ page }) => {
  await openHydrated(page, '/sr/people');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Čitaoci');
  await expect(page.getByRole('link', { name: /Boban/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Jelena Marković/ })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Filtriraj čitaoce' }).fill('nis');
  await expect(page).toHaveURL(/\/sr\/people\?q=nis$/);
  await expect(page.getByRole('link', { name: /Jelena Marković/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Boban/ })).toHaveCount(0);
  // her shelf in miniature: the books themselves, each a link to its page
  const shelf = page.getByRole('list', { name: 'Polica, Jelena Marković' });
  await expect(shelf.getByRole('link', { name: /^1984/ })).toHaveAttribute(
    'href',
    '/sr/books/1984',
  );
  // a guest has no city, so no "from my city" tab
  await expect(page.getByRole('link', { name: 'Iz mog grada' })).toHaveCount(0);
});

test('a guest sees the statistics and switches between the lists', async ({ page }) => {
  await page.goto('/sr/stats');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Statistika');
  await expect(page.getByText(/\d+ čitalaca, \d+ prim\S+ na policama/)).toBeVisible();
  const tabs = page.getByRole('navigation', { name: 'Statistika' });
  await expect(tabs.getByRole('link', { name: 'Najposedovanije' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('link', { name: /Dina/ })).toBeVisible();

  await tabs.getByRole('link', { name: 'Žanrovi' }).click();
  await expect(page).toHaveURL(/\/sr\/stats\?tab=genres$/);
  // a genre is a shelf with its books on it
  const genre = page.getByRole('listitem').filter({ has: page.getByText('Klasici') });
  const count = Number((await genre.getByText(/^\s*\d+ knjig/).textContent())?.match(/\d+/)?.[0]);
  await expect(page.getByRole('list', { name: 'Klasici' }).getByRole('link')).toHaveCount(count);
  await page.getByRole('link', { name: /Naučna fantastika/ }).click();
  await expect(page).toHaveURL(/\/sr\/books\?genre=science_fiction$/);
});

test('statistics are rendered on the server in English @once', async ({ page }) => {
  const html = await (await page.request.get('/en/stats?tab=rated')).text();
  expect(html).toContain('Best rated');
  expect(html).toContain('Only books with at least 2 ratings.');
});

// boban: auth.spec signs ana.cita out everywhere, which would end a parallel session
test('similar taste asks a guest to sign in and shows a reader their matches', async ({ page }) => {
  await page.goto('/sr/similar');
  await expect(
    page.getByRole('main').getByRole('link', { name: 'Prijavi se', exact: true }),
  ).toHaveAttribute('href', '/sr/login?next=%2Fsimilar');

  await signIn(page, 'boban@example.test');
  await page.goto('/sr/similar');
  const marko = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: 'Marko Ilić', exact: true }) });
  await expect(marko).toBeVisible();
  await expect(marko).toContainText(/\d+%\s*poklapanja/);
  await expect(page.getByRole('main').getByRole('link', { name: /Boban/ })).toHaveCount(0);

  // Ana has some of Boban's books and some he does not: the shared ones come first and say so
  const shelf = page.getByRole('list', { name: 'Polica, zajedničke knjige prve: Ana Petrović' });
  await expect(shelf.getByRole('link').first()).toHaveAccessibleName(/zajednička knjiga$/);
  await expect(shelf.getByRole('link').last()).not.toHaveAccessibleName(/zajednička knjiga$/);
});

test('a signed-in reader sees readers from their own city @once', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await page.goto('/sr/people');
  await page.getByRole('link', { name: 'Iz mog grada' }).click();
  await expect(page).toHaveURL(/\/sr\/people\?tab=city$/);
  await expect(page.getByRole('link', { name: /Marko Ilić/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Ana Petrović/ })).toHaveCount(0);
  // the reader is not in their own list
  await expect(page.getByRole('link', { name: /Boban/ })).toHaveCount(0);
});
