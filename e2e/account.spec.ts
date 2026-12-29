import { type Page, expect, test } from '@playwright/test';

import { emailTo, newReader, openHydrated, signIn, supabase } from './support';

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });

test('a forgotten password: the link of the email saves a new one @once', async ({ page }) => {
  const reader = await newReader('forgot');
  await openHydrated(page, '/sr/login');
  await page.getByRole('link', { name: 'Zaboravljena lozinka?' }).click();
  await expect(page.getByRole('heading', { name: 'Zaboravljena lozinka' })).toBeVisible();
  await field(page, 'Email').fill(reader.email);
  await page.getByRole('button', { name: 'Pošalji link' }).click();
  await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();

  const { link } = await emailTo(reader.email, 'Nova lozinka');
  expect(link).toMatch(/:4000\/sr\/new-password\?token=\w+$/);
  // on another device; opening the link signs nobody in, because mail programs open it too
  await page.context().clearCookies();
  await openHydrated(page, link);
  await page.goto('/sr/account');
  await expect(page).toHaveURL(/\/sr\/login/);

  // a leaked one is refused before the link is used up: "password", SHA-1 5BAA6...
  await openHydrated(page, link);
  await page.route('https://api.pwnedpasswords.com/range/5BAA6', (route) =>
    route.fulfill({
      body: '1E4C9B93F3F0682250B6CF8331B7EE68FD8:9',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await field(page, 'Nova lozinka').fill('password');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Ova lozinka je procurela na nekom drugom sajtu')).toBeVisible();

  await field(page, 'Nova lozinka').fill('another-password-1');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Lozinka je promenjena.')).toBeVisible();
  await expect(page).toHaveURL(/\/sr\/?$/);
  // the reader hears of every change
  const notice = await emailTo(reader.email, 'Lozinka je promenjena');
  expect(notice.link).toMatch(/\/sr\/forgot-password$/);

  // the link worked once, and the new password signs in
  await page.context().clearCookies();
  await openHydrated(page, link);
  await field(page, 'Nova lozinka').fill('another-password-2');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByRole('heading', { name: 'Link više ne važi' })).toBeVisible();
  await signIn(page, reader.email, 'another-password-1');
});

test('an address without an account gets the same answer @once', async ({ page }) => {
  await openHydrated(page, '/sr/forgot-password');
  await field(page, 'Email').fill('nobody-here@example.test');
  await page.getByRole('button', { name: 'Pošalji link' }).click();
  await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();
  await expect(page.getByText('link za novu lozinku je na putu')).toContainText(
    'nobody-here@example.test',
  );
});

test('a new password asks for the old one and signs out the other devices @once', async ({
  page,
  browser,
}) => {
  const reader = await newReader('password');
  const other = await browser.newPage();
  await signIn(other, reader.email, reader.password);
  await signIn(page, reader.email, reader.password);

  await openHydrated(page, '/sr/account');
  await page.getByRole('button', { name: 'Promeni lozinku' }).click();
  await field(page, 'Trenutna lozinka').fill('not-the-password');
  await field(page, 'Nova lozinka').fill('another-password-1');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Lozinka nije tačna.')).toBeVisible();
  await expect(field(page, 'Trenutna lozinka')).toBeFocused();

  await field(page, 'Trenutna lozinka').fill(reader.password);
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Lozinka je promenjena.')).toBeVisible();

  await page.goto('/sr/account');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nalog');
  await other.goto('/sr/account');
  await expect(other).toHaveURL(/\/sr\/login/);
  await other.close();
});

test('the old password is asked for after a link of an email too @once', async ({ page }) => {
  const reader = await newReader('linked');
  // signed in by a link and not by a password
  await supabase(
    `/auth/v1/recover?redirect_to=${encodeURIComponent('http://localhost:4000/sr/new-password')}`,
    { method: 'POST', body: JSON.stringify({ email: reader.email }) },
  );
  await openHydrated(page, (await emailTo(reader.email, 'Nova lozinka')).link);
  await field(page, 'Nova lozinka').fill('another-password-1');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page).toHaveURL(/\/sr\/?$/);

  await openHydrated(page, '/sr/account');
  await page.getByRole('button', { name: 'Promeni lozinku' }).click();
  await field(page, 'Trenutna lozinka').fill(reader.password);
  await field(page, 'Nova lozinka').fill('another-password-2');
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Lozinka nije tačna.')).toBeVisible();
});

test('a new address waits for both links, in the language of the emails @once', async ({
  page,
}) => {
  const reader = await newReader('address');
  const fresh = reader.email.replace('address', 'moved');
  await signIn(page, reader.email, reader.password);
  await openHydrated(page, '/sr/account');

  const english = page.getByRole('button', { name: 'English' });
  await english.click();
  await expect(page.getByText('Jezik mejlova je sačuvan.')).toBeVisible();
  await expect(english).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Promeni adresu' }).click();
  await page.getByLabel('Nova email adresa').fill(fresh);
  await page.getByRole('button', { name: 'Pošalji linkove' }).click();
  await expect(page.getByText(`Nova adresa ${fresh} čeka potvrdu.`)).toBeVisible();

  const subject = 'Confirm the new address';
  await openHydrated(page, (await emailTo(fresh, subject)).link);
  await page.getByRole('button', { name: 'Potvrdi promenu' }).click();
  await expect(page.getByRole('heading', { name: 'Još jedna potvrda' })).toBeVisible();
  await openHydrated(page, '/sr/account');
  await expect(page.getByText(reader.email, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await openHydrated(page, (await emailTo(reader.email, subject)).link);
  await page.getByRole('button', { name: 'Potvrdi promenu' }).click();
  await expect(page.getByText('Email adresa je promenjena.')).toBeVisible();
  await expect(page).toHaveURL(/\/sr\/account$/);
  await expect(page.getByText(fresh, { exact: true })).toBeVisible();
  await expect(page.getByText('čeka potvrdu')).toHaveCount(0);
});

test('deleting the account takes everything with it', async ({ page, isMobile }) => {
  const reader = await newReader('leaving');
  const picture = `/storage/v1/object/avatars/${reader.id}/me.png`;
  const uploaded = await supabase(
    picture,
    { method: 'POST', body: new Uint8Array(68), headers: { 'content-type': 'image/png' } },
    reader.token,
  );
  expect(uploaded.status).toBe(200);
  await signIn(page, reader.email, reader.password);
  expect((await page.request.get(`/sr/u/${reader.username}`)).status()).toBe(200);

  await page.getByRole('button', { name: isMobile ? 'Meni' : /^Moj nalog/ }).click();
  await page.getByRole('link', { name: 'Nalog', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Nalog');
  await page.getByRole('button', { name: 'Obriši nalog' }).click();
  const dialog = page.getByRole('dialog', { name: 'Obriši nalog' });
  await field(page, 'Lozinka, za potvrdu').fill('not-the-password');
  await dialog.getByRole('button', { name: 'Obriši zauvek' }).click();
  await expect(dialog.getByText('Lozinka nije tačna.')).toBeVisible();
  expect((await page.request.get(`/sr/u/${reader.username}`)).status()).toBe(200);

  await field(page, 'Lozinka, za potvrdu').fill(reader.password);
  await dialog.getByRole('button', { name: 'Obriši zauvek' }).click();
  await expect(page.getByRole('heading', { name: 'Nalog je obrisan' })).toBeVisible();

  expect((await page.request.get(`/sr/u/${reader.username}`)).status()).toBe(404);
  const file = await supabase(picture.replace('/avatars', '/public/avatars'));
  expect(file.ok).toBe(false);
  await page.goto('/sr/account');
  await expect(page).toHaveURL(/\/sr\/login/);
  await openHydrated(page, '/sr/login');
  await field(page, 'Email').fill(reader.email);
  await field(page, 'Lozinka').fill(reader.password);
  await page.getByRole('button', { name: 'Prijavi se' }).last().click();
  await expect(page.getByText('Pogrešan email ili lozinka.')).toBeVisible();
});

test('a form waits for a slow check for bots, and says so @once', async ({ page }) => {
  // stands in for Cloudflare's script: an error, then a token some seconds later
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `window.turnstile = {
          render: (_, options) => {
            setTimeout(() => options['error-callback']('300010'), 500);
            window.answer = () => options.callback('late');
            return 'w';
          },
          reset: () => {}, remove: () => {},
        };`,
    }),
  );
  const sent: unknown[] = [];
  await page.route('**/auth/v1/recover?*', async (route) => {
    const body = route.request().postDataJSON() as {
      gotrue_meta_security: { captcha_token?: string };
    };
    sent.push(body.gotrue_meta_security.captcha_token);
    await route.fulfill({
      status: 429,
      json: {
        code: 429,
        error_code: 'over_email_send_rate_limit',
        msg: 'For security purposes, you can only request this after 17 seconds.',
      },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await openHydrated(page, '/sr/forgot-password');
  await field(page, 'Email').fill('boban@example.test');
  await page.getByRole('button', { name: 'Pošalji link' }).click();
  await expect(page.getByText('Proveravamo da nisi robot.')).toBeVisible();
  expect(sent).toEqual([]);
  await page.evaluate(() => (window as unknown as { answer: () => void }).answer());
  await expect(page.getByText('Novi mejl možeš da zatražiš za minut.')).toBeVisible();
  await expect(page.getByText('Proveravamo da nisi robot.')).toBeHidden();
  expect(sent).toEqual(['late']);
});

test('the check for bots goes with the form, and its refusal is told @once', async ({ page }) => {
  // stands in for Cloudflare's script: a new token for every request
  await page.route('https://challenges.cloudflare.com/**', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `let n = 0, answer;
        window.turnstile = {
          render: (_, options) => { (answer = () => options.callback('token-' + ++n))(); return 'w'; },
          reset: () => answer(), remove: () => {},
        };`,
    }),
  );
  const sent: unknown[] = [];
  await page.route('**/auth/v1/token?grant_type=password', async (route) => {
    const body = route.request().postDataJSON() as {
      gotrue_meta_security: { captcha_token?: string };
    };
    sent.push(body.gotrue_meta_security.captcha_token);
    await route.fulfill({
      status: 400,
      json: { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: refused' },
      headers: { 'access-control-allow-origin': '*' },
    });
  });
  await openHydrated(page, '/sr/login');
  await field(page, 'Email').fill('boban@example.test');
  await field(page, 'Lozinka').fill('any-password');
  const submit = page.getByRole('button', { name: 'Prijavi se' }).last();
  await submit.click();
  await expect(page.getByText('Provera da nisi robot nije prošla.')).toBeVisible();
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => sent).toEqual(['token-1', 'token-2']);
});
