import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

import { LOOKS, openHydrated, putOn, signIn } from './support';

/**
 * WCAG 2.1 A/AA checks with axe on every page. Each page is opened once: the first look (palette
 * and theme) gets every rule, the others only the rules about colours, because a look changes
 * nothing else (all of them are variables under `data-tone` and `data-theme` on `<html>`).
 */
const GUEST_PAGES = [
  '/sr/',
  '/sr/books',
  '/sr/books/dune',
  '/sr/people',
  '/sr/stats',
  '/sr/stats?tab=rated',
  '/sr/stats?tab=wanted',
  '/sr/stats?tab=genres',
  '/sr/search?q=dina',
  '/sr/trades',
  '/sr/trades?tab=wanted',
  '/sr/u/boban',
  '/sr/login',
  '/sr/register',
  '/sr/confirm',
  '/sr/forgot-password',
  '/sr/new-password',
  '/sr/new-password?token=any',
  '/sr/confirm-email',
  '/sr/confirm-email?token=any',
  '/sr/goodbye',
  '/sr/no-such-page',
  '/sr/u/no-such-reader',
  '/stats',
];

const READER_PAGES = [
  '/sr/',
  '/sr/library',
  '/sr/similar',
  '/sr/similar?tab=books',
  '/sr/people',
  '/sr/friends',
  '/sr/trades',
  '/sr/trades?tab=wanted',
  '/sr/trades/mine',
  '/sr/trades/mine?tab=sent',
  '/sr/messages',
  '/sr/messages?tab=blocked',
  '/sr/messages/jelena',
  '/sr/u/marko_sf',
  '/sr/books/add',
  '/sr/books/add?q=andric',
  '/sr/search?q=beograd',
  '/sr/books/dune',
  '/sr/account',
];

type Violations = Awaited<ReturnType<AxeBuilder['analyze']>>['violations'];

/** Books as a list or on a shelf; every other test sees covers. */
async function useView(page: Page, view: 'list' | 'shelf'): Promise<void> {
  await page.context().addCookies([{ name: 'bb-view', value: view, url: 'http://localhost:4000' }]);
}

/** Axe would measure half-faded text: the page must have its data and stand still. */
async function still(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      !document.querySelector('[aria-busy="true"]') &&
      document.getAnimations().every(
        (a) =>
          a.playState !== 'running' ||
          // the fade at the edge of the tabs follows the scroll position, not the time
          a.timeline !== document.timeline ||
          a.effect?.getTiming().iterations === Infinity,
      ),
  );
}

/** Checks what the page shows now, in every look. */
async function expectAccessible(page: Page, name: string): Promise<void> {
  // a page that has just opened may still ask for its data
  await page.waitForTimeout(700);
  for (const [index, look] of LOOKS.entries()) {
    await putOn(page, look);
    await still(page);
    const violations = index === 0 ? await everyRule(page) : await colourRules(page);
    const problems = violations.map(
      (v) =>
        `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
          .map((n) => `${n.target.join(' ')}: ${n.any[0]?.message ?? ''}`)
          .join('\n  ')}`,
    );
    const where = `${name}, ${look.tone} ${look.theme}`;
    expect(problems, `${where}\n${problems.join('\n')}`).toEqual([]);
  }
}

async function everyRule(page: Page): Promise<Violations> {
  const axe = new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  return (await axe.analyze()).violations;
}

/**
 * The only rules whose answer depends on the colours. AxeBuilder has left axe in the page, and
 * asking it directly is about four times faster than another AxeBuilder.
 */
async function colourRules(page: Page): Promise<Violations> {
  return page.evaluate(async () => {
    const { axe } = window as unknown as {
      axe: { run(options: object): Promise<{ violations: Violations }> };
    };
    const runOnly = ['color-contrast', 'link-in-text-block'];
    return (await axe.run({ runOnly, resultTypes: ['violations'] })).violations;
  });
}

async function expectPageAccessible(page: Page, url: string): Promise<void> {
  await openHydrated(page, url);
  await expectAccessible(page, url);
}

for (const url of GUEST_PAGES) {
  test(`guest ${url}`, async ({ page }) => {
    await expectPageAccessible(page, url);
  });
}

test('signed-in reader pages', async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, 'boban@example.test');
  for (const url of READER_PAGES) await expectPageAccessible(page, url);
});

for (const view of ['list', 'shelf'] as const) {
  test(`books in the view "${view}"`, async ({ page }) => {
    test.setTimeout(90_000);
    await useView(page, view);
    await signIn(page, 'boban@example.test');
    for (const url of ['/sr/books', '/sr/library', '/sr/u/marko_sf', '/sr/similar?tab=books']) {
      await expectPageAccessible(page, url);
    }
  });
}

test('the trade request dialog', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/books/lefthand');
  await page.getByRole('tab', { name: /Ko je ima/ }).click();
  await page.getByRole('button', { name: /^Zatraži razmenu/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expectAccessible(page, 'trade dialog');
});

test('the forms of the account and the dialog that deletes it', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/account');
  await page.getByRole('button', { name: 'Promeni adresu' }).click();
  await page.getByRole('button', { name: 'Pošalji linkove' }).click();
  await expect(page.getByText('Unesi ispravnu email adresu.')).toBeVisible();
  await expectAccessible(page, 'form for the address');
  await page.getByRole('button', { name: 'Promeni lozinku' }).click();
  await page.getByRole('button', { name: 'Sačuvaj lozinku' }).click();
  await expect(page.getByText('Obavezno polje.')).toBeVisible();
  await expectAccessible(page, 'form for the password');
  await page.getByRole('button', { name: 'Obriši nalog' }).click();
  await expect(page.getByText(/dogovoren\S+ razmen/)).toBeVisible();
  await expectAccessible(page, 'dialog that deletes the account');
});

test('the dialog that asks for the condition of a copy', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/books/1984');
  await page.getByRole('button', { name: 'Ponudi za razmenu' }).click();
  await page.getByRole('button', { name: 'Ponudi', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expectAccessible(page, 'condition dialog');
});

test('the open menus and the search dialog', async ({ page, isMobile }) => {
  test.slow();
  await signIn(page, 'boban@example.test');
  if (isMobile) {
    await page.getByRole('button', { name: /^Meni/ }).click();
    await expectAccessible(page, 'menu sheet');
    await page.getByRole('button', { name: 'Izgled', exact: true }).click();
  } else {
    await page.getByRole('button', { name: /^Društvo/ }).click();
    await expectAccessible(page, 'menu group');
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  }
  await expect(page.getByRole('radio', { name: 'Mahovina' })).toBeAttached();
  await expect(page.getByText('Mahovina')).toBeVisible();
  await expectAccessible(page, 'look settings');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox').fill('an');
  await expect(page.getByRole('group', { name: 'Čitaoci' })).toBeVisible();
  await expectAccessible(page, 'search dialog');
});
