import { expect, test } from '@playwright/test';

import { chooseLater, confirmationLink, openHydrated } from './support';

// The whole MVP path in one run: a new reader signs up, puts a book on the shelf and rates it,
// then a guest finds the reader and sees the book on their profile and their rating counted.
test.describe('reader journey', () => {
  // One run is enough: sign-up sends a real email to the local Mailpit inbox.
  test.skip(({ isMobile }) => isMobile, 'desktop only');

  test('sign up, add a book, rate it; a guest finds it all', async ({ page, browser }) => {
    const username = `journey.${Date.now().toString(36)}`;
    const email = `${username.replace('.', '')}@example.test`;

    // sign up and confirm the email
    await openHydrated(page, '/sr/register');
    await page.getByLabel('Korisničko ime').fill(username);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Lozinka', { exact: true }).fill('e2e-password-123');
    await page.getByRole('button', { name: 'Napravi nalog' }).last().click();
    await expect(page.getByRole('heading', { name: 'Proveri email' })).toBeVisible();
    await page.goto(await confirmationLink(email));
    await expect(page).toHaveURL(/\/sr\/?$/);

    // find the book through "Add a book" (our catalogue first) and put it on the shelf
    await openHydrated(page, '/sr/books/add');
    await page.getByRole('searchbox', { name: 'Naslov, autor ili ISBN' }).fill('andric');
    await page.getByRole('link', { name: /Na Drini ćuprija/ }).click();
    await expect(page).toHaveURL(/\/sr\/books\/drina$/);
    await page.getByRole('button', { name: 'Dodaj u biblioteku' }).click();
    await chooseLater(page);
    await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();

    // rate it
    const mine = page.getByRole('radiogroup', { name: 'Tvoja ocena' });
    await mine.getByRole('radio', { name: '5 od 5' }).click();
    await expect(page.getByText('Ocena je sačuvana.')).toBeVisible();

    // a guest (a browser without the reader's cookies) finds the reader by username
    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    await openHydrated(guest, '/sr/search');
    await guest.getByRole('searchbox', { name: 'Pojam za pretragu' }).fill(username);
    // exact: the search also offers to look for the same words beyond the site
    await guest.getByRole('link', { name: username, exact: true }).click();
    await expect(guest).toHaveURL(new RegExp(`/sr/u/${username.replace('.', '\\.')}$`));

    // the profile lists the book with the reader's rating, and offers no editing
    const book = guest.getByRole('link', { name: /Na Drini ćuprija/ });
    await expect(book).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Uredi profil' })).toHaveCount(0);

    // the book page names the reader among its owners; rating asks the guest to sign in
    await book.click();
    await expect(guest).toHaveURL(/\/sr\/books\/drina$/);
    await guest.getByRole('tab', { name: /Ko je ima/ }).click();
    await expect(
      guest
        .getByRole('tabpanel')
        .getByRole('link', { name: new RegExp(username.replace('.', '\\.')) }),
    ).toBeVisible();
    await guest.getByRole('link', { name: 'Prijavi se da oceniš' }).click();
    await expect(guest).toHaveURL(/\/sr\/login/);

    await guestContext.close();
  });
});
