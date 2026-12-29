import { type Page, expect, test } from '@playwright/test';

import { GUEST_PAGES, READER_PAGES } from './pages';
import { openHydrated, signIn } from './support';

/**
 * On a slow connection the server's page is there before its scripts. A click made meanwhile is
 * kept and repeated once the page is ready, on the element it was made on. It is lost when the
 * browser has replaced that element, which happens when a template draws something else until its
 * data arrives. So every control the server sent has to be the same one afterwards.
 */

/** Books of every kind for this reader: here, in another edition, wished for, not on the shelf. */
const BOOKS = ['dune', 'dune-1978', 'lefthand', 'solaris'].map((slug) => `/sr/books/${slug}`);

interface Watched extends Window {
  serverControls?: { control: Element; parts: Element[]; name: string }[];
}

/** Remembers the controls as soon as the HTML is read, which is before any script of the app. */
async function watchControls(page: Page): Promise<void> {
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      if (document.readyState !== 'interactive') return;
      const controls = document.querySelectorAll('a, button, input, select, textarea, summary');
      (window as Watched).serverControls = [...controls].map((control) => ({
        control,
        parts: [...control.querySelectorAll('*')],
        name: (control.getAttribute('aria-label') ?? control.textContent).trim(),
      }));
    });
  });
}

/** Angular takes both marks away: `ngh` when it takes an element over, `jsaction` at the end. */
async function awake(page: Page): Promise<void> {
  await page.waitForFunction(
    () => (window as Watched).serverControls && !document.querySelector('[ngh], [jsaction]'),
  );
}

async function expectSameControls(page: Page, urls: string[]): Promise<void> {
  await watchControls(page);
  const replaced: string[] = [];
  for (const url of urls) {
    await page.goto(url, { waitUntil: 'commit' });
    await awake(page);
    const names = await page.evaluate(() =>
      ((window as Watched).serverControls ?? [])
        .filter(({ control, parts }) => [control, ...parts].some((part) => !part.isConnected))
        .map(({ name }) => name),
    );
    replaced.push(...names.map((name) => `${url}: ${name}`));
  }
  expect(replaced).toEqual([]);
}

test('a guest finds the same controls when a page wakes up @once', async ({ page }) => {
  test.setTimeout(90_000);
  await expectSameControls(page, GUEST_PAGES);
});

test('a reader finds the same controls when a page wakes up @once', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, 'boban@example.test');
  await expectSameControls(page, [...new Set([...READER_PAGES, ...BOOKS])]);
});

test('a click before the scripts arrive is not lost @once', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  let arrive = (): void => undefined;
  const scripts = new Promise<void>((resolve) => (arrive = resolve));
  await page.route('**/*.js', async (route) => {
    await scripts;
    await route.continue();
  });
  await page.goto('/sr/books/hailmary', { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Ukloni', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  arrive();
  await expect(page.getByRole('dialog', { name: 'Ukloniti knjigu sa police?' })).toBeVisible();
});

test('a book does not offer to be added before it is known who has it @once', async ({ page }) => {
  await signIn(page, 'boban@example.test');
  await openHydrated(page, '/sr/books?q=marijo');
  let answer = (): void => undefined;
  const shelf = new Promise<void>((resolve) => (answer = resolve));
  await page.route('**/rest/v1/user_books?*', async (route) => {
    await shelf;
    await route.continue();
  });
  await page
    .getByRole('link', { name: /Projekat Zdravo Marijo/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: 'Sva izdanja' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dodaj u biblioteku' })).toBeHidden();
  answer();
  await expect(page.getByText('U tvojoj biblioteci')).toBeVisible();
});
