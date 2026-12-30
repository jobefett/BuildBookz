import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

/**
 * Reporting a review, a profile, a message and an edition. The Edge Function `reports` runs
 * neither in CI nor on every machine, so the tests answer for it; what it stores and removes is
 * checked in supabase/tests/23_reports.test.sql.
 */

interface Asked {
  action: string;
  reason: string;
  note?: string;
  author?: string;
  book?: string;
  message?: string;
}

/** Answers for the function and keeps what it was asked. */
async function stubReports(page: Page, status = 200, answer: object = {}): Promise<Asked[]> {
  const asked: Asked[] = [];
  await page.route('**/functions/v1/reports', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers });
    asked.push(route.request().postDataJSON() as Asked);
    return route.fulfill({ status, json: answer, headers });
  });
  return asked;
}

const dialogOf = (page: Page, name: string) => page.getByRole('dialog', { name });

async function reportReview(page: Page): Promise<void> {
  await page
    .getByRole('button', { name: /^Još radnji za recenziju/ })
    .first()
    .click();
  await page.getByRole('menuitem', { name: 'Prijavi recenziju' }).click();
}

test('a review: a reason is needed, then the reader hears what comes next', async ({ page }) => {
  const asked = await stubReports(page);
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/books/hobbit');
  await reportReview(page);

  const dialog = dialogOf(page, 'Prijavi recenziju');
  await expect(dialog).toContainText('Prijavu čita samo vlasnik sajta.');
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Izaberi šta nije u redu.');
  await dialog.getByText('Nešto drugo').click();
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Napiši šta nije u redu.');
  expect(asked).toEqual([]);

  await dialog.getByLabel('Objasni ukratko').fill('  Odaje kraj knjige  ');
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  const sent = dialogOf(page, 'Hvala, prijava je poslata');
  await expect(sent).toContainText('javiti ti mejlom');
  await expect(sent.getByRole('heading')).toBeFocused();
  expect(asked).toHaveLength(1);
  expect(asked[0]).toMatchObject({
    action: 'review',
    reason: 'other',
    note: 'Odaje kraj knjige',
    author: expect.any(String),
    book: expect.any(String),
  });

  // blocking is offered, and still asks before it does anything
  await sent.getByRole('button', { name: 'Blokiraj' }).click();
  await expect(page.getByRole('dialog', { name: /^Blokirati/ })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Odustani' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a profile, a message and an edition each have their own reasons @once', async ({ page }) => {
  const asked = await stubReports(page);
  await signIn(page, 'boban@example.test');

  await openHydrated(page, '/sr/u/marko_sf');
  await page.getByRole('button', { name: 'Još radnji za Marko Ilić' }).click();
  await page.getByRole('menuitem', { name: 'Prijavi profil' }).click();
  let dialog = dialogOf(page, 'Prijavi profil');
  await dialog.getByText('Lažno predstavljanje').click();
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await page.getByRole('button', { name: 'Gotovo' }).click();

  await openHydrated(page, '/sr/messages/marko_sf');
  const theirs = page.getByRole('button', { name: 'Prijavi poruku' });
  await theirs.last().focus();
  await theirs.last().press('Enter');
  dialog = dialogOf(page, 'Prijavi poruku');
  await expect(dialog).toContainText('a ostatak razgovora ne');
  await dialog.getByText('Reklama ili prevara').click();
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await page.getByRole('button', { name: 'Gotovo' }).click();

  await openHydrated(page, '/sr/books/hobbit');
  await page.getByRole('button', { name: 'Prijavi izdanje' }).click();
  dialog = dialogOf(page, 'Prijavi izdanje');
  await expect(dialog).not.toContainText('ne saznaje od koga');
  await dialog.getByText('Pogrešna ili neprikladna slika korice').click();
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Blokiraj' })).toHaveCount(0);

  expect(asked.map(({ action, reason }) => `${action}: ${reason}`)).toEqual([
    'profile: fake',
    'message: spam',
    'edition: cover',
  ]);
  expect(asked[1].message).toEqual(expect.any(String));
});

test('a report that is refused says why and keeps what was typed @once', async ({ page }) => {
  await stubReports(page, 429, { error: 'too_many', wait: 600 });
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/books/hobbit');
  await reportReview(page);
  const dialog = dialogOf(page, 'Prijavi recenziju');
  await dialog.getByText('Uvrede ili uznemiravanje').click();
  await dialog.getByLabel('Dodaj objašnjenje (opciono)').fill('Druga rečenica');
  await dialog.getByRole('button', { name: 'Pošalji prijavu' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Nastavi za oko 10 min.');
  await expect(dialog.getByRole('textbox')).toHaveValue('Druga rečenica');
});

test('a guest is told to sign in or to write an email @once', async ({ page }) => {
  await openHydrated(page, '/books/hobbit');
  await page.getByRole('button', { name: 'Report the edition' }).click();
  const dialog = dialogOf(page, 'Report inappropriate content');
  await expect(dialog.getByRole('link', { name: 'contact@buildbookz.com' })).toHaveAttribute(
    'href',
    'mailto:contact@buildbookz.com',
  );
  await dialog.getByRole('link', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fbooks%2Fhobbit$/);
});
