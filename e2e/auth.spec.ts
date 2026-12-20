import { expect, test } from '@playwright/test';

import { confirmationLink, openHydrated, signIn } from './support';

test('a guest sees public pages and is sent to sign-in for private ones', async ({ page }) => {
  await page.goto('/sr/u/boban');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Boban');
  await expect(page.getByText('recenzije').first()).toBeVisible();

  await page.goto('/sr/library');
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Flibrary$/);
});

test('an unknown reader gets a 404 page', async ({ page }) => {
  const response = await page.goto('/sr/u/nobody-here');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Čitalac nije pronađen');
});

test('sign-in survives a reload (session in cookies, rendered on the server) and sign-out ends it', async ({
  page,
  isMobile,
}) => {
  await signIn(page, 'anacita@example.test');

  const html = await (await page.request.get('/sr/')).text();
  expect(html).toContain('Nedavno na tvojoj polici');

  await page.goto('/sr/library');
  await expect(page).toHaveURL(/\/sr\/library$/);

  await page.goto('/sr/profile');
  await expect(page).toHaveURL(/\/sr\/u\/ana\.cita$/);
  await expect(page.getByRole('button', { name: 'Uredi profil' })).toBeVisible();

  // phones: the menu sheet signs out too
  await page.getByRole('button', { name: isMobile ? 'Meni' : /^Moj nalog/ }).click();
  await page.getByRole('button', { name: 'Odjavi se' }).click();
  await expect(page.getByText('Odjavljen si.')).toBeVisible();
  const after = await (await page.request.get('/sr/')).text();
  expect(after).toContain('Pogledaj šta čitaju ljudi oko tebe.');
});

test('wrong password shows an error', async ({ page }) => {
  await openHydrated(page, '/sr/login');
  await page.getByLabel('Email').fill('anacita@example.test');
  await page.getByLabel('Lozinka', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Prijavi se' }).last().click();
  await expect(page.getByText('Pogrešan email ili lozinka.')).toBeVisible();
});

test.describe('new reader', () => {
  // One run is enough: sign-up sends a real email to the local Mailpit inbox.
  test.skip(({ isMobile }) => isMobile, 'desktop only');

  test('signs up, confirms the email, edits the profile', async ({ page }) => {
    // typed with a capital letter: the name keeps it, the username and address do not
    const typed = `E2e.${Date.now().toString(36)}`;
    const username = typed.toLowerCase();
    const email = `${username.replace('.', '')}@example.test`;

    await openHydrated(page, '/sr/register');
    await page.getByLabel('Korisničko ime').fill(typed);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Lozinka', { exact: true }).fill('e2e-password-123');
    await page.getByRole('button', { name: 'Napravi nalog' }).last().click();
    await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();

    await page.goto(await confirmationLink(email));
    await expect(page).toHaveURL(/\/sr\/?$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(typed);

    await openHydrated(page, '/sr/profile');
    await expect(page).toHaveURL(new RegExp(`/sr/u/${username.replace('.', '\\.')}$`));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(typed);
    await page.getByRole('button', { name: 'Uredi profil' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Grad').fill('Novi Sad');
    await dialog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(page.getByText('Profil je sačuvan.')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Novi Sad')).toBeVisible();
  });
});
