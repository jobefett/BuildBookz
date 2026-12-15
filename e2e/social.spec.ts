import { type Page, expect, test } from '@playwright/test';

import { signIn } from './support';

/**
 * Phase 10a: friends, trade requests and "Books for you". Each project uses its own pair of
 * seeded readers, so parallel runs never share a friendship or a trade request (and none of
 * them is ana.cita, whom auth.spec signs out everywhere).
 */

async function switchTo(page: Page, email: string): Promise<void> {
  await page.context().clearCookies();
  await signIn(page, email);
}

test('a reader asks another to be friends, who accepts; then the friendship ends', async ({
  page,
  isMobile,
}) => {
  const [a, b] = isMobile
    ? [
        { email: 'markosf@example.test', name: 'Marko Ilić', username: 'marko_sf' },
        { email: 'nikolar@example.test', name: 'Nikola Radić', username: 'nikola.r' },
      ]
    : [
        { email: 'jelena@example.test', name: 'Jelena Marković', username: 'jelena' },
        { email: 'milica@example.test', name: 'Milica Jovanović', username: 'milica' },
      ];

  await signIn(page, a.email);
  await page.goto(`/sr/u/${b.username}`);
  await page.getByRole('button', { name: `Poveži se sa ${b.name}` }).click();
  await expect(page.getByRole('button', { name: /^Zahtev poslat/ })).toBeVisible();
  await page.goto('/sr/friends');
  await expect(page.getByRole('heading', { name: 'Poslati zahtevi (1)' })).toBeVisible();

  await switchTo(page, b.email);
  await page.goto('/sr/friends');
  await expect(page.getByRole('heading', { name: 'Zahtevi (1)', exact: true })).toBeVisible();
  await page.getByRole('button', { name: `Prihvati zahtev od ${a.name}` }).click();
  await expect(page.getByRole('heading', { name: /^Zahtevi/ })).toHaveCount(0);
  // the profile link (the row also has a "Poruka za …" link)
  const friend = page.getByRole('link', { name: new RegExp(`^${a.name}`) });
  await expect(friend).toBeVisible();
  await expect(friend).toContainText(/zajedni/);

  // the other side sees the friendship on the profile too
  await switchTo(page, a.email);
  await page.goto(`/sr/u/${b.username}`);
  await page.getByRole('button', { name: /^Prijatelj ✓/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Ukloni' }).click();
  await expect(page.getByRole('button', { name: `Poveži se sa ${b.name}` })).toBeVisible();
});

test('a trade request is accepted, and both readers see the other contact', async ({
  page,
  isMobile,
}) => {
  // the requester offers one of their own trade books for the owner's trade book
  const trade = isMobile
    ? {
        requester: 'markosf@example.test',
        requesterName: 'Marko Ilić',
        owner: 'nikolar@example.test',
        ownerName: 'Nikola Radić',
        slug: 'hazari',
        title: 'Hazarski rečnik',
        offered: 'Solaris',
        ownerContact: 'nikola.knjige@example.test',
      }
    : {
        requester: 'milica@example.test',
        requesterName: 'Milica Jovanović',
        owner: 'jelena@example.test',
        ownerName: 'Jelena Marković',
        slug: 'crime',
        title: 'Zločin i kazna',
        offered: 'Hobit',
        ownerContact: 'Telegram @jelena_cita',
      };
  const note = `Probna razmena ${Date.now()}`;

  await signIn(page, trade.requester);
  await page.goto(`/sr/books/${trade.slug}`);
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await page.getByRole('button', { name: `Zatraži razmenu od ${trade.ownerName}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('U zamenu nudim').selectOption({ label: trade.offered });
  await dialog.getByLabel('Poruka (nije obavezna)').fill(note);
  await dialog.getByRole('button', { name: 'Pošalji zahtev' }).click();
  await expect(page.getByRole('link', { name: 'Zahtev poslat' })).toBeVisible();

  await switchTo(page, trade.owner);
  await page.goto('/sr/trades');
  const request = page.getByRole('listitem').filter({ hasText: note });
  await expect(request).toContainText(trade.title);
  await expect(request).toContainText(`U zamenu nudi: ${trade.offered}`);
  await request.getByRole('button', { name: 'Prihvati' }).click();
  await expect(request).toContainText('Dogovoreno.');

  await switchTo(page, trade.requester);
  await page.goto('/sr/trades?tab=sent');
  const sent = page.getByRole('listitem').filter({ hasText: note });
  await expect(sent).toContainText(`Kontakt (${trade.ownerName}): ${trade.ownerContact}`);
});

test('a guest who asks for a trade is sent to sign in', async ({ page }) => {
  await page.goto('/sr/books/dune');
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await page.getByRole('button', { name: /^Zatraži razmenu/ }).click();
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Fbooks%2Fdune$/);
});

test('"Books for you" recommends what readers of similar taste liked', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await page.goto('/sr/similar');
  await page.getByRole('link', { name: 'Knjige za tebe' }).click();
  await expect(page).toHaveURL(/\/sr\/similar\?tab=books$/);
  const book = page.getByRole('link', { name: /Sto godina samoće/ });
  await expect(book).toBeVisible();
  await expect(book).toContainText(/sviđa se \d+ čitao/);
  // books on the reader's own shelf are never recommended
  await expect(page.getByRole('link', { name: /Dina/ })).toHaveCount(0);
});

test('friends and trades are for signed-in readers only', async ({ page }) => {
  await page.goto('/sr/friends');
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Ffriends$/);
  await page.goto('/sr/trades');
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Ftrades$/);
});
