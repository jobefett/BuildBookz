import { expect, test } from '@playwright/test';

import { confirmationEmail, openHydrated, signIn } from './support';

test('pages for one reader send a guest to sign-in and back @once', async ({ request }) => {
  for (const path of [
    '/library',
    '/books/add?q=dina',
    '/friends',
    '/trades/mine?tab=sent',
    '/messages',
    '/messages/boban',
  ]) {
    const response = await request.get(`/sr${path}`);
    const { pathname, searchParams } = new URL(response.url());
    expect([pathname, searchParams.get('next')], path).toEqual(['/sr/login', path]);
  }
});

test('an unknown reader gets a 404 page @once', async ({ page }) => {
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

test('wrong password shows an error @once', async ({ page }) => {
  await openHydrated(page, '/sr/login');
  await page.getByLabel('Email').fill('anacita@example.test');
  await page.getByLabel('Lozinka', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Prijavi se' }).last().click();
  await expect(page.getByText('Pogrešan email ili lozinka.')).toBeVisible();
});

test('the email speaks the language of the sign-up @once', async ({ page }) => {
  const username = `mail.${Date.now().toString(36)}`;
  const email = `${username.replace('.', '')}@example.test`;
  await openHydrated(page, '/register');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('e2e-password-123');
  await page.getByRole('button', { name: 'Create account' }).last().click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  const { subject, link } = await confirmationEmail(email);
  expect(subject).toBe('Confirm your email address');
  await page.goto(link);
  await expect(page).toHaveURL(/:4000\/confirm\?token=/);
});

test('a confirmation link that no longer works leads to sign-in @once', async ({ page }) => {
  await openHydrated(page, '/auth/callback?next=%2Fsr%2F&token_hash=used-already');
  await page.getByRole('button', { name: 'Potvrdi adresu' }).click();
  await expect(page).toHaveURL(/\/sr\/login\?confirmed=failed$/);
  await expect(page.getByText('Link za potvrdu nije ispravan ili je istekao.')).toBeVisible();
});
