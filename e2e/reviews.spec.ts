import { expect, test } from '@playwright/test';

import { signIn } from './support';

test('a guest sees the average and written reviews; rating leads to sign-in', async ({ page }) => {
  await page.goto('/sr/books/dune');
  // three ratings, but only Boban wrote text: the list shows written reviews only
  await expect(page.getByText('· 3 ocene')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Recenzije (1)' })).toBeVisible();
  await expect(page.getByText('Svet koji se oseća stvarnije od našeg.')).toBeVisible();

  await page
    .getByRole('radiogroup', { name: 'Tvoja ocena' })
    .getByRole('radio', { name: '4 od 5' })
    .click();
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Fbooks%2Fdune$/);
});

test('a reader rates a book, writes a review, changes and deletes it', async ({
  page,
  isMobile,
}) => {
  // each project uses its own reader and book, so parallel runs do not share counts;
  // the book has no review from that reader in the seed
  const book = isMobile
    ? { email: 'boban@example.test', slug: 'hobbit', others: [5, 5], written: 1 }
    : { email: 'jelena@example.test', slug: 'solaris', others: [5], written: 1 };
  const average = (mine: number) => {
    const all = [...book.others, mine];
    return (all.reduce((a, b) => a + b, 0) / all.length).toFixed(1).replace('.', ',');
  };
  const ratings = (n: number) => `· ${n} ${n === 1 ? 'ocena' : 'ocene'}`;

  await signIn(page, book.email);
  await page.goto(`/sr/books/${book.slug}`);
  const mine = page.getByRole('radiogroup', { name: 'Tvoja ocena' });
  await expect(mine.getByRole('radio', { checked: true })).toHaveCount(0);

  // a click saves the rating at once; no text, so the review list does not change
  await mine.getByRole('radio', { name: '3 od 5' }).click();
  await expect(page.getByText('Ocena je sačuvana.')).toBeVisible();
  await expect(page.getByText(ratings(book.others.length + 1))).toBeVisible();
  await expect(page.getByText(average(3), { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: `Recenzije (${book.written})` })).toBeVisible();

  // the keyboard moves and chooses
  await mine.getByRole('radio', { name: '3 od 5' }).press('ArrowRight');
  await expect(mine.getByRole('radio', { name: '4 od 5' })).toBeFocused();
  await expect(page.getByText(average(4), { exact: true })).toBeVisible();

  await page.reload();
  await expect(mine.getByRole('radio', { name: '4 od 5' })).toHaveAttribute('aria-checked', 'true');

  // the text is written in a dialog that already knows the rating
  await page.getByRole('button', { name: 'Napiši recenziju' }).click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('radiogroup', { name: 'Ocena' }).getByRole('radio', { name: '4 od 5' }),
  ).toHaveAttribute('aria-checked', 'true');
  await dialog.getByLabel('Tekst (nije obavezno)').fill('  U jednom dahu, do poslednje strane.  ');
  await dialog.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page.getByText('Recenzija je sačuvana.')).toBeVisible();
  await expect(page.getByRole('tab', { name: `Recenzije (${book.written + 1})` })).toBeVisible();
  // the reader's own review comes first
  await expect(page.getByRole('tabpanel').locator('article').first()).toContainText(
    'U jednom dahu, do poslednje strane.',
  );

  // change it, then delete it
  await page.getByRole('button', { name: 'Uredi svoju recenziju' }).click();
  await dialog.getByRole('radio', { name: '5 od 5' }).click();
  await dialog.getByRole('button', { name: 'Sačuvaj' }).click();
  await expect(page.getByText(average(5), { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Uredi recenziju' }).click();
  await dialog.getByRole('button', { name: 'Obriši' }).click();
  await page
    .getByRole('dialog', { name: 'Obrisati ocenu i recenziju?' })
    .getByRole('button', { name: 'Obriši' })
    .click();
  await expect(page.getByText('Ocena i recenzija su obrisane.')).toBeVisible();
  await expect(page.getByRole('tab', { name: `Recenzije (${book.written})` })).toBeVisible();
  await expect(page.getByText(ratings(book.others.length))).toBeVisible();
  await expect(mine.getByRole('radio', { checked: true })).toHaveCount(0);

  // a rating without text is removed right next to the stars
  await mine.getByRole('radio', { name: '2 od 5' }).click();
  await expect(page.getByText(ratings(book.others.length + 1))).toBeVisible();
  await page.getByRole('button', { name: /^Ukloni ocenu/ }).click();
  await page
    .getByRole('dialog', { name: 'Ukloniti ocenu?' })
    .getByRole('button', { name: 'Ukloni' })
    .click();
  await expect(page.getByText('Ocena je uklonjena.')).toBeVisible();
  await expect(page.getByText(ratings(book.others.length))).toBeVisible();
  await expect(mine.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Ukloni ocenu/ })).toHaveCount(0);
});
