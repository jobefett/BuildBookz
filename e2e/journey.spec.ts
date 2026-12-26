import { expect, test } from '@playwright/test';

import { chooseLater, confirmationEmail, openHydrated } from './support';

// A new visitor has not closed the quick guide yet (the other tests start with it closed).
test.use({ storageState: { cookies: [], origins: [] } });

// The whole path of a new reader in one run, and the only sign-up of all tests, because it sends
// a real email to the local Mailpit inbox: sign up, look at the guide, edit the profile, put a
// book on the shelf and rate it; then a guest finds the reader and the book on their profile.
test('a new reader signs up, adds a book and rates it; a guest finds it all @once', async ({
  page,
  browser,
}) => {
  test.slow();
  // typed with a capital letter: the name keeps it, the username and address do not
  const typed = `Journey.${Date.now().toString(36)}`;
  const username = typed.toLowerCase();
  const email = `${username.replace('.', '')}@example.test`;
  const profile = new RegExp(`/sr/u/${username.replace('.', '\\.')}$`);

  await test.step('sign up and confirm the email', async () => {
    await openHydrated(page, '/sr/register');
    await page.getByLabel('Korisničko ime').fill(typed);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Lozinka', { exact: true }).fill('e2e-password-123');
    await page.getByRole('button', { name: 'Napravi nalog' }).last().click();
    await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();
    // a reader is there once the address is confirmed
    expect((await page.request.get(`/sr/u/${username}`)).status()).toBe(404);
    const { subject, link } = await confirmationEmail(email);
    expect(subject).toBe('Potvrdi email adresu');
    // the email is read on another device: nothing there remembers the sign-up
    await page.context().clearCookies();
    await openHydrated(page, link);
    // opening the link is not enough, because mail programs do that too
    expect((await page.request.get(`/sr/u/${username}`)).status()).toBe(404);
    await page.getByRole('button', { name: 'Potvrdi adresu' }).click();
    await expect(page).toHaveURL(/\/sr\/?$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(typed);
    expect((await page.request.get(`/sr/u/${username}`)).status()).toBe(200);
  });

  await test.step('the shelf is empty, so the quick guide is offered, once', async () => {
    const invite = page.getByRole('region', {
      name: 'Prvi put ovde? Ovako radi BuildBookz.',
    });
    await invite.getByRole('button', { name: 'Pokreni brzi vodič' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Preskoči' }).click();
    await expect(dialog).toHaveCount(0);

    await openHydrated(page, '/sr/');
    // the invitation would come 1.2 s after the page is ready
    await page.waitForTimeout(2000);
    await expect(invite).toHaveCount(0);
  });

  await test.step('edit the profile', async () => {
    await openHydrated(page, '/sr/profile');
    await expect(page).toHaveURL(profile);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(typed);
    await page.getByRole('button', { name: 'Uredi profil' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Grad').fill('Novi Sad');
    // more pictures in a row than the folder has room for: each one takes the place of the last
    const picture = dialog.locator('bb-avatar img');
    for (let change = 0, shown = ''; change < 7; change++) {
      await dialog.locator('input[type=file]').setInputFiles('public/apple-touch-icon.png');
      await expect(picture).toHaveAttribute('src', /\/avatars\/.+\.webp$/);
      if (shown) await expect(picture).not.toHaveAttribute('src', shown);
      shown = (await picture.getAttribute('src')) ?? '';
    }
    await dialog.getByRole('button', { name: 'Sačuvaj' }).click();
    await expect(page.getByText('Profil je sačuvan.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Novi Sad')).toBeVisible();
  });

  await test.step('find a book through "Add a book" and put it on the shelf', async () => {
    await openHydrated(page, '/sr/books/add');
    await page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' }).fill('andric');
    await page.getByRole('link', { name: /Na Drini ćuprija/ }).click();
    await expect(page).toHaveURL(/\/sr\/books\/drina$/);
    await page.getByRole('button', { name: 'Dodaj u biblioteku' }).click();
    await chooseLater(page);
    await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
  });

  await test.step('rate it', async () => {
    const mine = page.getByRole('radiogroup', { name: 'Tvoja ocena' });
    await mine.getByRole('radio', { name: '5 od 5' }).click();
    await expect(page.getByText('Ocena je sačuvana.')).toBeVisible();
  });

  await test.step('a guest finds the reader and the book', async () => {
    // a browser without the reader's cookies
    const context = await browser.newContext();
    const guest = await context.newPage();
    await openHydrated(guest, '/sr/search');
    await guest.getByRole('searchbox', { name: 'Pojam za pretragu' }).fill(username);
    // exact: the search also offers to look for the same words beyond the site
    await guest.getByRole('link', { name: typed, exact: true }).click();
    await expect(guest).toHaveURL(profile);

    // the profile lists the book, and offers no editing
    const book = guest.getByRole('link', { name: /Na Drini ćuprija/ });
    await expect(book).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Uredi profil' })).toHaveCount(0);

    // the book page names the reader among its owners
    await book.click();
    await expect(guest).toHaveURL(/\/sr\/books\/drina$/);
    await guest.getByRole('tab', { name: /Ko je ima/ }).click();
    await expect(
      guest.getByRole('tabpanel').getByRole('link', { name: typed, exact: true }),
    ).toBeVisible();
    await context.close();
  });
});
