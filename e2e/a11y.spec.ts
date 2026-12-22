import AxeBuilder from '@axe-core/playwright';
import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

/**
 * WCAG 2.1 A/AA checks with axe on every page in the light and the dark theme, and the contrast
 * of every page in the other two palettes (on phones of a few pages). Both come from cookies (`bb-theme`, `bb-tone`), which
 * index.html reads before the first paint.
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
  '/sr/no-such-page',
  '/sr/u/no-such-reader',
  '/en/stats',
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
];

async function useTheme(page: Page, theme: 'light' | 'dark', tone = 'lampa'): Promise<void> {
  const url = 'http://localhost:4000';
  await page.context().addCookies([
    { name: 'bb-theme', value: theme, url },
    { name: 'bb-tone', value: tone, url },
  ]);
}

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

async function expectAccessible(page: Page, url: string, open = true): Promise<void> {
  if (open) {
    await page.goto(url);
    await page.waitForFunction(() => !document.querySelector('[ngh]'));
  }
  await page.waitForTimeout(1200);
  await still(page);
  await check(url, new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']));
}

async function check(url: string, axe: AxeBuilder): Promise<void> {
  const results = await axe.analyze();
  const problems = results.violations.map(
    (v) =>
      `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
        .map((n) => `${n.target.join(' ')}: ${n.any[0]?.message ?? ''}`)
        .join('\n  ')}`,
  );
  expect(problems, `${url}\n${problems.join('\n')}`).toEqual([]);
}

for (const theme of ['light', 'dark'] as const) {
  test.describe(`accessibility, ${theme} theme`, () => {
    test.beforeEach(async ({ page }) => useTheme(page, theme));

    for (const url of GUEST_PAGES) {
      test(`guest ${url}`, async ({ page }) => {
        await expectAccessible(page, url);
      });
    }

    test('signed-in reader pages', async ({ page }) => {
      test.setTimeout(180_000);
      await signIn(page, 'boban@example.test');
      for (const url of READER_PAGES) await expectAccessible(page, url);
    });

    for (const view of ['list', 'shelf'] as const) {
      test(`books in the view "${view}"`, async ({ page }) => {
        test.setTimeout(90_000);
        await useView(page, view);
        await signIn(page, 'boban@example.test');
        for (const url of ['/sr/books', '/sr/library', '/sr/u/marko_sf', '/sr/similar?tab=books']) {
          await expectAccessible(page, url);
        }
      });
    }

    test('the trade request dialog', async ({ page }) => {
      await signIn(page, 'boban@example.test');
      await page.goto('/sr/books/lefthand');
      await page.waitForFunction(() => !document.querySelector('[ngh]'));
      await page.getByRole('tab', { name: /Ko je ima/ }).click();
      await page.getByRole('button', { name: /^Zatraži razmenu/ }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await expectAccessible(page, 'trade dialog', false);
    });

    test('the dialog that asks for the condition of a copy', async ({ page }) => {
      await signIn(page, 'boban@example.test');
      await openHydrated(page, '/sr/books/1984');
      await page.getByRole('button', { name: 'Ponudi za razmenu' }).click();
      await page.getByRole('button', { name: 'Ponudi', exact: true }).click();
      await expect(page.getByRole('alert')).toBeVisible();
      await expectAccessible(page, 'condition dialog', false);
    });

    test('the open menus and the search dialog', async ({ page, isMobile }) => {
      await signIn(page, 'boban@example.test');
      if (isMobile) {
        await page.getByRole('button', { name: /^Meni/ }).click();
        await expectAccessible(page, 'menu sheet', false);
        await page.getByRole('button', { name: 'Izgled', exact: true }).click();
      } else {
        await page.getByRole('button', { name: /^Društvo/ }).click();
        await expectAccessible(page, 'menu group', false);
        await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
      }
      await expect(page.getByRole('radio', { name: 'Mahovina' })).toBeAttached();
      await expect(page.getByText('Mahovina')).toBeVisible();
      await expectAccessible(page, 'look settings', false);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Control+k');
      await page.getByRole('combobox').fill('an');
      await expect(page.getByRole('group', { name: 'Čitaoci' })).toBeVisible();
      await expectAccessible(page, 'search dialog', false);
    });
  });
}

/*
 * The other two palettes change only colours, so each page is opened once and its contrast is
 * measured in both themes without loading it again.
 */
const FEW_PAGES = [
  '/sr/',
  '/sr/books',
  '/sr/books/dune',
  '/sr/friends',
  '/sr/trades',
  '/sr/trades/mine',
];

for (const tone of ['papir', 'mahovina']) {
  for (const reader of [false, true]) {
    const who = reader ? 'signed-in reader' : 'guest';
    test(`palette ${tone}, ${who}`, async ({ page, isMobile }) => {
      test.setTimeout(240_000);
      await useTheme(page, 'light', tone);
      if (reader) await signIn(page, 'boban@example.test');
      const pages = reader ? READER_PAGES : GUEST_PAGES;
      for (const url of isMobile ? pages.filter((page) => FEW_PAGES.includes(page)) : pages) {
        await openHydrated(page, url);
        await page.waitForTimeout(700);
        for (const theme of ['light', 'dark']) {
          await page.evaluate((name) => (document.documentElement.dataset['theme'] = name), theme);
          await still(page);
          const axe = new AxeBuilder({ page }).withRules(['color-contrast', 'link-in-text-block']);
          await check(`${url}, ${tone} ${theme}`, axe);
        }
      }
    });
  }
}
