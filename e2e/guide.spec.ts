import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

// These visitors have not closed the guide yet (the other tests start with it closed).
test.use({ storageState: { cookies: [], origins: [] } });

test('a guest walks through the guide, which keeps nothing but that it was closed', async ({
  page,
}) => {
  await openHydrated(page, '/sr/');
  const invite = page.getByRole('region', { name: 'Koju od ovih imaš kod kuće?' });
  const first = invite.getByRole('button', { name: /^Imam „/ }).first();
  const title = (await first.getAttribute('aria-label'))!.slice('Imam „'.length, -1);
  await first.click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2 })).toContainText(
    `Ovako ${title} stoji na tvojoj polici.`,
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

  await dialog.getByRole('link', { name: 'Napravi nalog' }).click();
  await expect(page).toHaveURL(/\/sr\/register$/);
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'bb-guide': 'closed' });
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

test('a reader starts the guide from the settings; the book they choose stays off the shelf', async ({
  page,
  isMobile,
}) => {
  await signIn(page, isMobile ? 'jelena@example.test' : 'milica@example.test');

  await openHydrated(page, '/sr/books');
  if (isMobile) {
    await page.getByRole('button', { name: 'Meni' }).click();
    await page.getByRole('button', { name: 'Izgled', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  }
  await page.getByRole('button', { name: /Kako radi BuildBookz/ }).click();
  const invite = page.getByRole('region', { name: 'Koju od ovih imaš kod kuće?' });
  // only books the reader does not keep are offered
  const first = invite.getByRole('button', { name: /^Imam „/ }).first();
  const title = (await first.getAttribute('aria-label'))!.slice('Imam „'.length, -1);
  await first.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { level: 2 })).toContainText(
    `Ovako ${title} stoji na tvojoj polici.`,
  );
  await dialog.getByRole('button', { name: 'Ko je traži?' }).click();
  await dialog
    .getByRole('button', { name: /^Biram „/ })
    .first()
    .click();
  await dialog.getByRole('link', { name: 'Dodaj knjigu' }).click();
  await expect(page).toHaveURL(/\/sr\/books\/add$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dodaj knjigu');

  await openHydrated(page, '/sr/library');
  await expect(page.getByRole('main').getByRole('list').last()).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: title })).toHaveCount(0);
});
