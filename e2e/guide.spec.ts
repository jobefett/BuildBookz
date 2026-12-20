import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { openHydrated, shelve, signIn } from './support';

// These visitors have not closed the guide yet (the other tests start with it closed).
test.use({ storageState: { cookies: [], origins: [] } });

const PRINCE = '10000000-0000-4000-8000-000000000014';

test('a guest walks through the guide; the chosen book waits for the new account', async ({
  page,
}) => {
  await openHydrated(page, '/sr/');
  const invite = page.getByRole('region', { name: 'Koju od ovih imaš kod kuće?' });
  const first = invite.getByRole('button', { name: /^Imam „/ }).first();
  const title = (await first.getAttribute('aria-label'))!.slice('Imam „'.length, -1);
  await first.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2 })).toContainText(
    `${title} je na tvojoj polici.`,
  );
  await expect(dialog.getByText('Katalog svih polica')).toBeVisible();
  const axe = await new AxeBuilder({ page })
    .include('bb-guide')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(axe.violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Ko je traži?' }).click();
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(
    `Ana iz tvog kraja baš traži ${title}.`,
  );
  await dialog
    .getByRole('group', { name: 'Anina polica' })
    .getByRole('button', { name: /^Biram „/ })
    .first()
    .click();
  await expect(dialog.getByRole('heading', { name: 'Nađete se i zamenite.' })).toBeVisible();

  await dialog.getByRole('link', { name: `Napravi nalog, ${title} te čeka` }).click();
  await expect(page).toHaveURL(/\/sr\/register$/);
  await expect(dialog).toHaveCount(0);
  const kept = await page.evaluate(() => [
    localStorage.getItem('bb-guide'),
    JSON.parse(localStorage.getItem('bb-guide-book') ?? 'null')?.title,
  ]);
  expect(kept).toEqual(['closed', title]);
});

test('× closes the guide for good and shows where it waits', async ({ page }) => {
  await openHydrated(page, '/sr/');
  const invite = page.getByRole('region', { name: 'Koju od ovih imaš kod kuće?' });
  await invite.getByRole('button', { name: 'Zatvori uputstvo' }).click();
  await expect(invite).toHaveCount(0);
  // a bubble at the gear, or a toast where the bar has no room for it
  await expect(page.getByText(/^Uputstvo te čeka (ovde, u podešavanjima|u meniju)/)).toBeVisible();

  await openHydrated(page, '/sr/');
  // the invitation would come 1.2 s after the page is ready
  await page.waitForTimeout(2000);
  await expect(invite).toHaveCount(0);
});

test('a reader starts the guide from the settings; a guest’s choice lands on the shelf', async ({
  page,
  isMobile,
}) => {
  // one sign-in for both parts (the local auth server limits sign-ins per minute)
  await signIn(page, isMobile ? 'jelena@example.test' : 'milica@example.test');

  // from the settings, without keeping anything
  await openHydrated(page, '/sr/books');
  if (isMobile) {
    await page.getByRole('button', { name: 'Meni' }).click();
    await page.getByRole('button', { name: 'Izgled', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  }
  await page.getByRole('button', { name: /Kako radi BuildBookz/ }).click();
  const invite = page.getByRole('region', { name: 'Koju od ovih imaš kod kuće?' });
  await invite.getByRole('button', { name: 'Nijednu, ali pokaži mi' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2 })).toContainText(/^Recimo da imaš /);
  await dialog.getByRole('button', { name: 'Ko je traži?' }).click();
  await dialog
    .getByRole('button', { name: /^Biram „/ })
    .first()
    .click();
  await dialog.getByRole('link', { name: 'Dodaj knjigu' }).click();
  await expect(page).toHaveURL(/\/sr\/books\/add$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dodaj knjigu');

  // the book chosen as a guest goes on the shelf on the home page;
  // a book no other test counts, and each project has its own reader
  await shelve(page, 'prince', 'none');
  await page.evaluate(
    (id) =>
      localStorage.setItem(
        'bb-guide-book',
        JSON.stringify({ id, title: 'Mali princ', at: Date.now() }),
      ),
    PRINCE,
  );
  await openHydrated(page, '/sr/');
  await expect(page.getByText('Mali princ je na tvojoj polici.')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Nedavno na tvojoj polici' }).getByRole('link', {
      name: /Mali princ/,
    }),
  ).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('bb-guide-book'))).toBeNull();

  await shelve(page, 'prince', 'none');
});
