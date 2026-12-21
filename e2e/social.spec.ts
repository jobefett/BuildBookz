import { type Page, expect, test } from '@playwright/test';

import { openHydrated, shelve, signIn } from './support';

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
  const friend = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: a.name, exact: true }) });
  await expect(friend).toContainText(/zajedni/);
  await expect(friend.getByRole('list', { name: new RegExp(`${a.name}$`) })).toBeVisible();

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
  await page
    .getByRole('button', { name: `Zatraži razmenu: ${trade.title}, ${trade.ownerName}` })
    .click();
  const dialog = page.getByRole('dialog');
  // nothing in return is not a request: a book of one's own, or explicitly a gift
  await dialog.getByRole('button', { name: 'Pošalji zahtev' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Molim kao poklon');
  await dialog.getByRole('radio', { name: /^Jednu svoju knjigu/ }).check();
  // the reader's books for trade come first, the rest of their shelf after them
  await expect(dialog.getByRole('group', { name: 'Za razmenu' })).toBeVisible();
  await dialog.getByRole('radio', { name: new RegExp(`^${trade.offered}`) }).check();
  await dialog.getByLabel('Poruka (nije obavezna)').fill(note);
  await dialog.getByRole('button', { name: 'Pošalji zahtev' }).click();
  await expect(page.getByRole('link', { name: 'Zahtev poslat' })).toBeVisible();

  await switchTo(page, trade.owner);
  await page.goto('/sr/trades/mine');
  const request = page.getByRole('listitem').filter({ hasText: note });
  await expect(request).toContainText(trade.title);
  // what the owner would get stands across from their own book, which is in a known condition
  await expect(request).toContainText(`${trade.requesterName} traži tvoju knjigu`);
  await expect(request).toContainText(new RegExp(`Dobijaš\\s*${trade.offered}`));
  await request.getByRole('button', { name: 'Prihvati' }).click();
  await expect(request).toContainText('Dogovoreno');

  await switchTo(page, trade.requester);
  await page.goto('/sr/trades/mine?tab=sent');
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
  // The address changes a moment before the readers tab leaves, and its
  // mini shelves link the same book, so look only inside the list.
  const list = page.getByRole('list', { name: 'Knjige za tebe' });
  const book = page.getByRole('link', { name: /Sto godina samoće/ });
  await expect(list.getByRole('link', { name: /Sto godina samoće/ })).toBeVisible();
  await expect(list.getByRole('listitem').filter({ has: book })).toContainText(
    /sviđa se \d+ čitao/,
  );
  // books on the reader's own shelf are never recommended
  await expect(page.getByRole('link', { name: /Dina/ })).toHaveCount(0);
});

test('friends are for signed-in readers only', async ({ page }) => {
  await page.goto('/sr/friends');
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Ffriends$/);
});

test('guests see what is offered and wanted; their own requests need sign-in', async ({ page }) => {
  await page.goto('/sr/trades');
  await expect(page.getByRole('heading', { name: 'Sve razmene' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Nude se' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('link', { name: 'Primljeni' })).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link', { name: /Moje razmene/ })).toHaveCount(0);
  const offers = page.getByRole('list', { name: 'Knjige ponuđene za razmenu' });
  await expect(offers).toContainText('Zadužbina');
  await offers
    .getByRole('button', { name: /^Zatraži razmenu/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Ftrades%3Ftab%3Doffers$/);

  await page.goto('/sr/trades?tab=wanted');
  const wanted = page.getByRole('list', { name: 'Knjige koje čitaoci traže' });
  await expect(wanted).toContainText('Želi je');
  await expect(wanted.getByRole('button')).toHaveCount(0);

  // the old address of the reader's own requests leads to "Moje razmene", after sign-in
  await page.goto('/sr/trades?tab=sent');
  await expect(page).toHaveURL(/\/sr\/login\?next=%2Ftrades%2Fmine%3Ftab%3Dsent$/);
});

test('a reader asks for a book from the list of offers, then withdraws', async ({
  page,
  isMobile,
}) => {
  // pairs that already share a trade request, so no new link between readers is made
  const ask = isMobile
    ? { reader: 'nikolar@example.test', title: 'Zadužbina', ownerName: 'Boban' }
    : { reader: 'jelena@example.test', title: 'Solaris', ownerName: 'Marko Ilić' };
  const note = `Sa liste ${Date.now()}`;

  await signIn(page, ask.reader);
  await openHydrated(page, '/sr/trades?tab=offers');
  const row = page
    .getByRole('list', { name: 'Knjige ponuđene za razmenu' })
    .getByRole('listitem')
    .filter({ hasText: ask.title })
    .filter({ hasText: ask.ownerName });
  await row
    .getByRole('button', { name: `Zatraži razmenu: ${ask.title}, ${ask.ownerName}` })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /^Molim kao poklon/ }).check();
  await dialog.getByLabel('Poruka (nije obavezna)').fill(note);
  await dialog.getByRole('button', { name: 'Pošalji zahtev' }).click();
  await expect(row.getByRole('link', { name: 'Zahtev poslat' })).toBeVisible();

  // from "Sve razmene" to the reader's own requests
  await page
    .getByRole('main')
    .getByRole('link', { name: /^Moje razmene/ })
    .click();
  await expect(page).toHaveURL(/\/sr\/trades\/mine$/);
  await page.getByRole('link', { name: /^Poslati/ }).click();
  const sent = page.getByRole('listitem').filter({ hasText: note });
  await expect(sent).toContainText(`${ask.ownerName} ima knjigu koju tražiš`);
  await expect(sent).toContainText('Ništa, tražiš je kao poklon');
  await sent.getByRole('button', { name: 'Povuci zahtev' }).click();
  await expect(sent).toContainText('Povučeno');
});

test('an owner offers a book to a reader who wants it, and both confirm the trade', async ({
  page,
  isMobile,
}) => {
  const trade = isMobile
    ? {
        owner: 'nikolar@example.test',
        ownerName: 'Nikola Radić',
        wisher: 'markosf@example.test',
        wisherName: 'Marko Ilić',
        slug: 'drina',
        title: 'Na Drini ćuprija',
      }
    : {
        owner: 'jelena@example.test',
        ownerName: 'Jelena Marković',
        wisher: 'milica@example.test',
        wisherName: 'Milica Jovanović',
        slug: 'dervis',
        title: 'Derviš i smrt',
      };
  const note = `Ponuda ${Date.now()}`;

  // the wisher wants the book, the owner has it (whatever an earlier run left behind)
  await signIn(page, trade.wisher);
  await shelve(page, trade.slug, 'wishlist');
  await switchTo(page, trade.owner);
  await shelve(page, trade.slug, 'owned');

  await page.getByRole('tab', { name: /Ko je želi/ }).click();
  await page
    .getByRole('button', { name: `Ponudi razmenu: ${trade.title}, ${trade.wisherName}` })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`${trade.wisherName} želi „${trade.title}“`);
  await dialog.getByRole('radio', { name: /^Poklanjam/ }).check();
  await dialog.getByLabel('Poruka (nije obavezna)').fill(note);
  // the copy was never offered, so the reader who gets it must learn what it is like
  await dialog.getByRole('button', { name: 'Pošalji ponudu' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Izaberi stanje');
  await dialog.getByRole('radio', { name: /^Čitana/ }).check();
  await dialog.getByRole('button', { name: 'Pošalji ponudu' }).click();
  await expect(page.getByRole('link', { name: 'Ponuda poslata' })).toBeVisible();

  // the reader who wants it accepts and confirms first
  await switchTo(page, trade.wisher);
  await openHydrated(page, '/sr/trades/mine');
  const offer = page.getByRole('listitem').filter({ hasText: note });
  await expect(offer).toContainText(`${trade.ownerName} ti poklanja knjigu koju želiš`);
  await expect(offer).toContainText('Stanje: Čitana');
  await offer.getByRole('button', { name: 'Prihvati' }).click();
  await expect(offer).toContainText('Dogovoreno');
  await offer.getByRole('button', { name: 'Razmena obavljena' }).click();
  await expect(page.getByRole('dialog')).toContainText(`Na tvoju policu dolazi „${trade.title}“.`);
  await page.getByRole('dialog').getByRole('button', { name: 'Potvrdi' }).click();
  await expect(offer).toContainText('Tvoja potvrda je zabeležena.');

  // the owner confirms too
  await switchTo(page, trade.owner);
  await openHydrated(page, '/sr/trades/mine?tab=sent');
  const sent = page.getByRole('listitem').filter({ hasText: note });
  await expect(sent).toContainText('Druga strana je već potvrdila.');
  await sent.getByRole('button', { name: 'Razmena obavljena' }).click();
  await expect(page.getByRole('dialog')).toContainText(`Sa tvoje police odlazi „${trade.title}“.`);
  await page.getByRole('dialog').getByRole('button', { name: 'Potvrdi' }).click();
  await expect(sent.getByRole('button', { name: 'Razmena obavljena' })).toHaveCount(0);
  await expect(sent).toContainText('Razmena obavljena');

  // the book moved from one shelf to the other
  await page.goto(`/sr/books/${trade.slug}`);
  await expect(page.getByRole('button', { name: 'Dodaj u biblioteku' })).toBeVisible();
  await switchTo(page, trade.wisher);
  await page.goto(`/sr/books/${trade.slug}`);
  await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
});

test('an owner asks for a book in return; the trade is agreed, then did not happen', async ({
  page,
  isMobile,
}) => {
  // the owner asks for one of the trade books of the reader who wants their book
  const trade = isMobile
    ? {
        owner: 'nikolar@example.test',
        ownerName: 'Nikola Radić',
        wisher: 'markosf@example.test',
        wisherName: 'Marko Ilić',
        back: 'Solaris',
      }
    : {
        owner: 'jelena@example.test',
        ownerName: 'Jelena Marković',
        wisher: 'milica@example.test',
        wisherName: 'Milica Jovanović',
        back: 'Hobit',
      };
  const note = `Zauzvrat ${Date.now()}`;

  await signIn(page, trade.wisher);
  await shelve(page, 'lefthand', 'wishlist');
  await switchTo(page, trade.owner);
  await shelve(page, 'lefthand', 'owned');

  await page.getByRole('tab', { name: /Ko je želi/ }).click();
  await page
    .getByRole('button', { name: `Ponudi razmenu: Leva ruka tame, ${trade.wisherName}` })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(
    dialog.getByRole('radio', { name: new RegExp(`^Jednu knjigu koju ${trade.wisherName}`) }),
  ).toBeChecked();
  await dialog.getByRole('radio', { name: new RegExp(`^${trade.back}`) }).check();
  await dialog.getByRole('radio', { name: /^Kao nova/ }).check();
  await dialog.getByLabel('Poruka (nije obavezna)').fill(note);
  await dialog.getByRole('button', { name: 'Pošalji ponudu' }).click();
  await expect(page.getByRole('link', { name: 'Ponuda poslata' })).toBeVisible();

  // the reader who wants it sees which of their books the owner chose, and agrees
  await switchTo(page, trade.wisher);
  await openHydrated(page, '/sr/trades/mine');
  const offer = page.getByRole('listitem').filter({ hasText: note });
  await expect(offer).toContainText(`${trade.ownerName} ti nudi knjigu koju želiš`);
  await expect(offer).toContainText(new RegExp(`Daješ\\s*${trade.back}`));
  await expect(offer).toContainText('je bira sa tvoje liste za razmenu');
  await offer.getByRole('button', { name: 'Prihvati' }).click();
  await expect(offer).toContainText('Dogovoreno');

  // the owner says it did not happen, and why
  await switchTo(page, trade.owner);
  await openHydrated(page, '/sr/trades/mine?tab=sent');
  const sent = page.getByRole('listitem').filter({ hasText: note });
  await sent.getByRole('button', { name: 'Razmena nije obavljena' }).click();
  const failed = page.getByRole('dialog', { name: 'Razmena nije obavljena' });
  await expect(failed).toContainText('Tvoja polica se ne menja.');
  await failed.getByRole('button', { name: 'Označi kao neobavljenu' }).click();
  await expect(failed.getByRole('alert')).toContainText('Izaberi razlog.');
  await failed.getByRole('radio', { name: /^Drugi čitalac nije došao/ }).check();
  await failed.getByRole('button', { name: 'Označi kao neobavljenu' }).click();
  await expect(failed).toHaveCount(0);
  await expect(sent).toContainText('Nije obavljena');
  await expect(sent).toContainText('Tvoj razlog: „Drugi čitalac nije došao.“');
  await expect(sent.getByRole('button', { name: 'Razmena obavljena' })).toHaveCount(0);

  // the other reader learns it with the reason; nothing moved on either shelf
  await switchTo(page, trade.wisher);
  await openHydrated(page, '/sr/trades/mine');
  await expect(offer).toContainText(
    `${trade.ownerName} javlja da razmena nije obavljena: „Drugi čitalac nije došao.“`,
  );
  await expect(offer).toContainText('Tvoja polica se ne menja.');
  await expect(offer).not.toContainText('Kontakt (');
});

test('a book is offered for trade together with its condition, and the offer is taken back', async ({
  page,
  isMobile,
}) => {
  const owner = isMobile
    ? { email: 'nikolar@example.test', name: 'Nikola Radić' }
    : { email: 'jelena@example.test', name: 'Jelena Marković' };
  await signIn(page, owner.email);
  await shelve(page, 'neuromancer', 'owned');

  await page.getByRole('button', { name: 'Ponudi za razmenu' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ponudi za razmenu' });
  await expect(dialog.getByRole('radio', { name: /^Kao nova/ })).toBeFocused();
  await dialog.getByRole('button', { name: 'Ponudi', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Izaberi stanje');
  await dialog.getByRole('radio', { name: /^Oštećena/ }).check();
  await dialog.getByRole('button', { name: 'Ponudi', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  // every visitor sees it next to the owner
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  const row = page.getByRole('listitem').filter({ hasText: owner.name });
  await expect(row).toContainText('nudi za razmenu');
  await row.getByRole('button', { name: /^Oštećena, promeni stanje/ }).click();
  const change = page.getByRole('dialog', { name: 'Stanje tvog primerka' });
  await change.getByRole('radio', { name: /^Čitana/ }).check();
  await change.getByRole('button', { name: 'Sačuvaj' }).click();

  // the same button on the page now tells the condition, and takes the offer back
  await page.getByRole('button', { name: 'Nudiš je za razmenu: Čitana' }).click();
  await change.getByRole('button', { name: 'Povuci iz razmene' }).click();
  await expect(row).not.toContainText('nudi za razmenu');
  // the condition stays with the copy
  await page.getByRole('button', { name: 'Ponudi za razmenu' }).click();
  await expect(dialog.getByRole('radio', { name: /^Čitana/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Otkaži' }).click();
});

test('the list of offers shows one genre, and a tab without the genre shows everything', async ({
  page,
}) => {
  await openHydrated(page, '/sr/trades');
  const offers = page.getByRole('list', { name: 'Knjige ponuđene za razmenu' });
  await expect(offers).toContainText('Zadužbina');
  await page.getByRole('button', { name: /^Žanr:/ }).click();
  await page.getByRole('link', { name: /^Fantastika/ }).click();
  await expect(page).toHaveURL(/genre=fantasy/);
  await expect(offers).not.toContainText('Zadužbina');
  await expect(offers).toContainText('Hobit');

  // the address works on its own too, and another tab starts with every genre
  await page.reload();
  await expect(offers).not.toContainText('Zadužbina');
  await page.getByRole('link', { name: /^Traže se/ }).click();
  await expect(page).toHaveURL(/tab=wanted$/);
});
