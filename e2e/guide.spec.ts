import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

import { confirmationLink, openHydrated, signIn } from './support';

// These visitors have not closed the guide yet (the other tests start with it closed).
test.use({ storageState: { cookies: [], origins: [] } });

const INVITE = 'Prvi put ovde? Ovako radi BuildBookz.';

async function axe(page: Page) {
  // a step fades in; half-way its words are paler than they will be
  await page.waitForFunction(() =>
    document
      .querySelector('bb-guide')!
      .getAnimations({ subtree: true })
      .every((animation) => animation.playState === 'finished'),
  );
  const result = await new AxeBuilder({ page })
    .include('bb-guide')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}

test('a guest walks through the quick guide, which keeps nothing but that it was closed', async ({
  page,
}) => {
  await openHydrated(page, '/sr/');
  const invite = page.getByRole('region', { name: INVITE });
  await expect(invite.getByText('Brzi vodič', { exact: true })).toBeVisible();
  await invite.getByRole('button', { name: 'Pokreni brzi vodič' }).click();

  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Korak 1 od 6')).toBeVisible();
  await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(
    'BuildBookz je polica za tvoje papirne knjige, na internetu.',
  );
  await axe(page);

  const next = dialog.getByRole('button', { name: /^Dalje/ });
  for (const heading of [
    'Dodaj knjige koje imaš kod kuće.',
    'Reci šta nudiš, a šta želiš.',
    'Nađi knjige i ljude.',
    'Dogovori razmenu.',
    'Gde je šta.',
  ]) {
    await next.click();
    await expect(dialog.getByRole('heading', { level: 2 })).toHaveText(heading);
  }
  await expect(dialog.getByText('Korak 6 od 6')).toBeVisible();
  await expect(dialog.getByText('Ovo je bio samo brzi pregled.')).toBeVisible();
  await expect(next).toHaveCount(0);
  await axe(page);

  await dialog.getByRole('link', { name: 'Napravi nalog' }).click();
  await expect(page).toHaveURL(/\/sr\/register$/);
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual({ 'bb-guide': 'closed' });
});

test('“Ne, hvala” closes the invitation for good and says where the guide waits', async ({
  page,
}) => {
  await openHydrated(page, '/sr/');
  const invite = page.getByRole('region', { name: INVITE });
  await invite.getByRole('button', { name: 'Ne, hvala' }).click();
  await expect(invite).toHaveCount(0);
  // a bubble at the gear, or a toast where the bar has no room for it
  await expect(
    page.getByText(/Brzi vodič te čeka (ovde, u podešavanjima|u meniju).*u podnožju strane/),
  ).toBeVisible();

  await openHydrated(page, '/sr/');
  // the invitation would come 1.2 s after the page is ready
  await page.waitForTimeout(2000);
  await expect(invite).toHaveCount(0);

  // the footer still opens the guide itself, at its first step
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByText('Detaljno uputstvo')).toHaveCount(0);
  await footer.getByRole('button', { name: 'Brzi vodič' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Korak 1 od 6')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('a reader starts the quick guide from the settings', async ({ page, isMobile }) => {
  await signIn(page, isMobile ? 'jelena@example.test' : 'milica@example.test');
  // the reader keeps books, so the home page offers nothing
  await page.waitForTimeout(2000);
  await expect(page.getByRole('region', { name: INVITE })).toHaveCount(0);

  await openHydrated(page, '/sr/books');
  if (isMobile) {
    await page.getByRole('button', { name: /^Meni/ }).click();
    await page.getByRole('button', { name: 'Izgled', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  }
  await page.getByRole('button', { name: /Brzi vodič.*u 6 koraka/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Korak 1 od 6')).toBeVisible();
  // a signed-in reader is not told about accounts
  await expect(dialog.getByText(/bez naloga/)).toHaveCount(0);

  await dialog.getByRole('button', { name: /Gde je šta/ }).click();
  await dialog.getByRole('link', { name: 'Dodaj knjigu' }).click();
  await expect(page).toHaveURL(/\/sr\/books\/add$/);
  await expect(dialog).toHaveCount(0);
});

test('a new reader whose shelf is empty is offered the quick guide after signing up', async ({
  page,
}) => {
  const email = `guide${Date.now().toString(36)}@example.test`;
  await openHydrated(page, '/sr/register');
  await page.getByLabel('Korisničko ime').fill(email.split('@')[0]);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Lozinka', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: 'Napravi nalog' }).last().click();
  await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();

  await page.goto(await confirmationLink(email));
  await expect(page).toHaveURL(/\/sr\/?$/);
  const invite = page.getByRole('region', { name: INVITE });
  await invite.getByRole('button', { name: 'Pokreni brzi vodič' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Preskoči' }).click();
  await expect(dialog).toHaveCount(0);

  await openHydrated(page, '/sr/');
  await page.waitForTimeout(2000);
  await expect(invite).toHaveCount(0);
});
