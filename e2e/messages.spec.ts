import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

/**
 * Phase 10b: messages (live through Realtime), "Seen", deleting, and blocking. Each project
 * uses its own readers, so parallel runs never share a conversation or a block with each other
 * or with social.spec (and none of them signs in as ana.cita, whom auth.spec signs out).
 */

interface Reader {
  email: string;
  username: string;
  name: string;
}

const BOBAN: Reader = { email: 'boban@example.test', username: 'boban', name: 'Boban' };
const MARKO: Reader = { email: 'markosf@example.test', username: 'marko_sf', name: 'Marko Ilić' };
const JELENA: Reader = {
  email: 'jelena@example.test',
  username: 'jelena',
  name: 'Jelena Marković',
};
const NIKOLA: Reader = {
  email: 'nikolar@example.test',
  username: 'nikola.r',
  name: 'Nikola Radić',
};
const MILICA: Reader = {
  email: 'milica@example.test',
  username: 'milica',
  name: 'Milica Jovanović',
};

/**
 * Opens a page and waits until the browser listens on the reader's live topic. The page before
 * may still be opening its own connection, which closes with it and never answers, so an answer
 * on any connection counts.
 */
async function openLive(page: Page, url: string): Promise<void> {
  let joined = false;
  page.on('websocket', (socket) =>
    socket.on('framereceived', ({ payload }) => {
      const text = String(payload);
      joined ||=
        text.includes('"phx_reply"') && text.includes('realtime:user:') && text.includes('"ok"');
    }),
  );
  await openHydrated(page, url);
  await expect.poll(() => joined, { timeout: 15_000 }).toBe(true);
}

/**
 * The unread count on the "Poruke" menu item (0 when there is no badge). Read in one step that
 * does not wait: counting first and reading the text after hangs when the badge disappears in
 * between (textContent waits for an element that never comes back).
 */
async function unread(page: Page): Promise<number> {
  const [count] = await page.locator('nav a[href$="/messages"] .bb-count').allTextContents();
  return count ? Number(count) : 0;
}

test('two readers write live: unread count, Seen and deleting', async ({
  page,
  browser,
  isMobile,
}) => {
  // friends in the seed on desktop, an accepted trade on mobile
  const [a, b] = isMobile ? [BOBAN, NIKOLA] : [BOBAN, MARKO];
  const text = `Probna poruka ${Date.now()}`;

  const other = await browser.newContext({ baseURL: 'http://localhost:4000' });
  const pageB = await other.newPage();
  try {
    await signIn(page, a.email);
    await signIn(pageB, b.email);
    await openLive(pageB, '/sr/messages');
    const before = await unread(pageB);

    await openLive(page, `/sr/messages/${b.username}`);
    const box = page.getByRole('textbox', { name: `Poruka za ${b.name}` });
    await box.fill(text);
    await box.press('Enter');
    // (the list next to the conversation shows the beginning of the last message too)
    const thread = page.getByRole('region', { name: `Poruke sa ${b.name}` });
    await expect(thread.getByText(text)).toBeVisible();
    await expect(box).toHaveValue('');
    await expect(page.getByText('Viđeno')).toHaveCount(0);

    // the other reader sees it without reloading: the conversation moves up, the count grows
    await expect(pageB.getByText(text)).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => unread(pageB), { timeout: 10_000 }).toBe(before + 1);

    await pageB
      .getByRole('link', { name: new RegExp(a.name) })
      .first()
      .click();
    await expect(pageB).toHaveURL(new RegExp(`/sr/messages/${a.username}$`));
    const threadB = pageB.getByRole('region', { name: `Poruke sa ${a.name}` });
    await expect(threadB.getByText(text)).toBeVisible();
    // the list stays next to the open conversation, except on a phone
    const list = pageB.getByRole('list', { name: 'Razgovori' });
    await expect(list).toBeVisible({ visible: !isMobile });
    if (!isMobile) {
      await expect(list.locator('[aria-current="page"]')).toContainText(a.name);
    }
    // (older unread messages from an interrupted run are read too)
    await expect.poll(() => unread(pageB), { timeout: 10_000 }).toBeLessThanOrEqual(before);

    // reading it shows "Seen" to the sender, live
    await expect(page.getByText('Viđeno')).toBeVisible({ timeout: 10_000 });

    // the sender deletes it: both sides see only the marker
    const sent = thread.getByRole('listitem').filter({ hasText: text });
    await sent.getByRole('button', { name: 'Obriši ovu poruku' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Obriši' }).click();
    await expect(page.getByText(text)).toHaveCount(0);
    await expect(thread.getByText('Poruka je obrisana').last()).toBeVisible();
    await expect(pageB.getByText(text)).toHaveCount(0, { timeout: 10_000 });
  } finally {
    await other.close();
  }
});

test('what was written to one reader does not stay for the next one @once', async ({ page }) => {
  // a phone shows either the list or a conversation
  await signIn(page, BOBAN.email);
  await openHydrated(page, `/sr/messages/${MARKO.username}`);
  await page.getByRole('textbox', { name: `Poruka za ${MARKO.name}` }).fill('Samo za Marka');
  await page
    .getByRole('list', { name: 'Razgovori' })
    .getByRole('link', { name: new RegExp(JELENA.name) })
    .click();
  await expect(page.getByRole('textbox', { name: `Poruka za ${JELENA.name}` })).toHaveValue('');
  // the way back on a computer is the browser's: the other conversation is open again
  await page.goBack();
  await expect(page.getByRole('heading', { name: MARKO.name })).toBeVisible();
});

test('a reader who wrote too much is told when to go on, and keeps the text @once', async ({
  page,
}) => {
  await signIn(page, BOBAN.email);
  await openHydrated(page, `/sr/messages/${MARKO.username}`);
  // what the database answers past its limit (pgTAP counts up to it)
  await page.route('**/rest/v1/messages*', (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({
          status: 429,
          json: { code: 'PT429', message: 'too_many', details: '600', hint: null },
          headers: { 'access-control-allow-origin': '*' },
        })
      : route.continue(),
  );
  const box = page.getByRole('textbox', { name: `Poruka za ${MARKO.name}` });
  await box.fill('Još jedna');
  await box.press('Enter');
  await expect(
    page.getByText('Previše poruka za kratko vreme. Nastavi za oko 10 min.'),
  ).toBeVisible();
  await expect(box).toHaveValue('Još jedna');
});

test('readers without a friendship or a trade request cannot write @once', async ({ page }) => {
  await signIn(page, MILICA.email);
  await openHydrated(page, `/sr/u/${BOBAN.username}`);
  await expect(page.getByRole('button', { name: `Poveži se sa ${BOBAN.name}` })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Pošalji poruku/ })).toHaveCount(0);

  await openHydrated(page, `/sr/messages/${BOBAN.username}`);
  await expect(
    page.getByText('Možete da se dopisujete kad ste prijatelji ili kad između vas postoji zahtev'),
  ).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
});

test('blocking a reader, who then cannot connect, and unblocking them', async ({
  page,
  isMobile,
}) => {
  // three sign-ins and a dozen pages: more than the default 30 s when the machine is busy
  test.slow();
  const [blocker, blocked] = isMobile ? [MARKO, MILICA] : [MILICA, NIKOLA];

  await signIn(page, blocker.email);
  // a block left behind by an interrupted run
  await openHydrated(page, '/sr/messages?tab=blocked');
  const leftover = page.getByRole('button', { name: `Odblokiraj ${blocked.name}` });
  if (await leftover.count()) {
    await leftover.click();
    await expect(leftover).toHaveCount(0);
  }

  await openHydrated(page, `/sr/u/${blocked.username}`);
  await page.getByRole('button', { name: `Još radnji za ${blocked.name}` }).click();
  await page.getByRole('menuitem', { name: 'Blokiraj' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`${blocked.name} neće dobiti obaveštenje`);
  await dialog.getByRole('button', { name: 'Blokiraj' }).click();
  await expect(page.getByText(`Blokirano: ${blocked.name}`)).toBeVisible();
  await expect(page.getByText('Blokiran', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: `Poveži se sa ${blocked.name}` })).toHaveCount(0);

  await openHydrated(page, `/sr/messages/${blocked.username}`);
  await expect(page.getByText(`${blocked.name} je na tvom spisku blokiranih`)).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);

  // the blocked reader is not told, but a friend request is refused
  await page.context().clearCookies();
  await signIn(page, blocked.email);
  await openHydrated(page, `/sr/u/${blocker.username}`);
  await page.getByRole('button', { name: `Poveži se sa ${blocker.name}` }).click();
  await expect(page.getByText('Nije uspelo. Pokušaj ponovo.')).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, blocker.email);
  await openHydrated(page, '/sr/messages?tab=blocked');
  await page.getByRole('button', { name: `Odblokiraj ${blocked.name}` }).click();
  await expect(page.getByText(`Odblokirano: ${blocked.name}`)).toBeVisible();
  await openHydrated(page, `/sr/u/${blocked.username}`);
  await expect(page.getByRole('button', { name: `Poveži se sa ${blocked.name}` })).toBeVisible();
});
