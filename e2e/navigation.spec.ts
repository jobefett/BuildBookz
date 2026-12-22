import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Glavna navigacija' });

/** Opens the menu with a group's pages: a dropdown of the bar, on phones the menu sheet. */
async function openGroup(page: Page, isMobile: boolean, group: string): Promise<void> {
  if (isMobile) {
    await page.getByRole('button', { name: /^Meni/ }).click();
    await expect(page.getByRole('dialog', { name: /^Meni/ })).toBeVisible();
  } else {
    await nav(page).getByRole('button', { name: group }).click();
  }
}

test('a guest sees the public menu groups and a note about the rest', async ({
  page,
  isMobile,
}) => {
  await openHydrated(page, '/sr/');
  if (!isMobile) {
    await expect(nav(page).getByRole('button')).toHaveText([/Istraži/, /Društvo/]);
    const social = nav(page).getByRole('button', { name: 'Društvo' });
    await social.click();
    await expect(social).toHaveAttribute('aria-expanded', 'true');
    await expect(nav(page).getByText('Posle prijave ovde su i tvoja biblioteka')).toBeVisible();

    // Escape closes it and gives the focus back
    await page.keyboard.press('Escape');
    await expect(social).toHaveAttribute('aria-expanded', 'false');
    await expect(social).toBeFocused();
  }

  await openGroup(page, isMobile, 'Istraži');
  await expect(nav(page).getByRole('link', { name: 'Moja biblioteka' })).toHaveCount(0);
  await nav(page).getByRole('link', { name: 'Statistika' }).click();
  await expect(page).toHaveURL(/\/sr\/stats$/);
  await openGroup(page, isMobile, 'Istraži');
  await expect(nav(page).getByRole('link', { name: 'Statistika' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('once a menu is open, the mouse opens the next one by moving to it', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'the menu is a sheet on phones');
  await signIn(page, 'boban@example.test');
  const group = (name: string) => nav(page).getByRole('button', { name });
  const open = async () => {
    const states = ['Istraži', 'Moje', 'Društvo'].map((name) =>
      group(name).getAttribute('aria-expanded'),
    );
    return (await Promise.all(states)).join();
  };
  await group('Moje').hover();
  expect(await open()).toBe('false,false,false');
  await group('Istraži').click();
  await group('Moje').hover();
  await expect.poll(open).toBe('false,true,false');
  await group('Društvo').hover();
  await expect.poll(open).toBe('false,false,true');
  await nav(page)
    .getByRole('link', { name: /^Sve razmene/ })
    .click();
  await expect(page).toHaveURL(/\/sr\/trades$/);
  await expect.poll(open).toBe('false,false,false');
});

test('a book opened from the library leads back to it, and the menu stays there', async ({
  page,
  isMobile,
}) => {
  await signIn(page, 'boban@example.test');
  if (!isMobile) {
    await expect(nav(page).getByRole('button')).toHaveText([/Istraži/, /Moje/, /Društvo/]);
  }

  await openHydrated(page, '/sr/library');
  // the list, not the folded note about books without a chosen edition above it
  await page.locator('bb-book-list a[href="/sr/books/dune"]').first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  const back = page.getByRole('link', { name: 'Nazad: Moja biblioteka' });
  await expect(back).toBeVisible();
  await openGroup(page, isMobile, 'Moje');
  await expect(nav(page).getByRole('link', { name: 'Moja biblioteka' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await page.keyboard.press('Escape');
  await back.click();
  await expect(page).toHaveURL(/\/sr\/library$/);
});

test('search results lead back to the same search', async ({ page }) => {
  await openHydrated(page, '/sr/search?q=dina');
  await page.getByRole('main').locator('a[href="/sr/books/dune"]').first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await page.getByRole('link', { name: 'Nazad: Pretraga' }).click();
  await expect(page).toHaveURL(/\/sr\/search\?q=dina$/);
});

test('a book page opened directly leads to the catalogue', async ({ page }) => {
  await page.goto('/sr/books/dune');
  await expect(page.getByRole('link', { name: 'Sve knjige', exact: true })).toHaveAttribute(
    'href',
    '/sr/books',
  );
});

test('search from anywhere: results while typing, arrows and Enter', async ({ page, isMobile }) => {
  await openHydrated(page, '/sr/people');
  if (isMobile) await page.getByRole('button', { name: 'Traži' }).click();
  else await page.keyboard.press('Control+k');
  const field = page.getByRole('combobox', { name: 'Traži knjige i čitaoce' });
  await expect(field).toBeFocused();
  await expect(page.getByRole('group', { name: 'Najviše na policama' })).toBeVisible();

  await field.fill('din');
  // Dina is also among the books most shelves have, which stand here until the results come
  await expect(page.getByRole('group', { name: 'Najviše na policama' })).toHaveCount(0);
  await expect(page.getByRole('option', { name: /Dina/ })).toHaveAttribute('aria-selected', 'true');
  await expect(
    page.getByRole('option', { name: /^Potraži „din“ i van našeg sajta/ }),
  ).toBeVisible();
  await field.press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Svi rezultati za „din“' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await field.press('ArrowUp');
  await field.press('Enter');
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('the palette and the theme are kept and used before the first paint', async ({
  page,
  isMobile,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await openHydrated(page, '/sr/');
  const html = page.locator('html');
  // a new visitor: the first palette, light or dark as the device is set
  await expect(html).toHaveAttribute('data-tone', 'lampa');
  await expect(html).toHaveAttribute('data-theme', 'dark');

  if (isMobile) {
    await page.getByRole('button', { name: /^Meni/ }).click();
    await page.getByRole('button', { name: 'Izgled', exact: true }).click();
  } else {
    await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  }
  await page.getByText('Mahovina').click();
  await page.getByText('Svetla', { exact: true }).click();
  await expect(html).toHaveAttribute('data-tone', 'mahovina');
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.reload({ waitUntil: 'commit' });
  await expect(html).toHaveAttribute('data-tone', 'mahovina');
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('animations can be turned off, whatever the device says, and stay off', async ({ page }) => {
  await openHydrated(page, '/sr/books');
  const html = page.locator('html');
  const wall = page.locator('bb-cover-wall .track').first();
  const drifts = () => wall.evaluate((el) => getComputedStyle(el).animationName !== 'none');
  await expect(html).toHaveAttribute('data-motion', 'on');
  expect(await drifts()).toBe(true);

  await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  const settings = page.getByRole('group', { name: 'Animacije' });
  await settings.getByText('Isključene').click();
  await expect(html).toHaveAttribute('data-motion', 'off');
  await expect(page.getByText('Miruju dok su animacije isključene.')).toBeVisible();
  expect(await drifts()).toBe(false);
  await page.reload({ waitUntil: 'commit' });
  await expect(html).toHaveAttribute('data-motion', 'off');

  // a device that asks for less motion is only the starting point
  await page.context().clearCookies();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openHydrated(page, '/sr/books');
  await expect(html).toHaveAttribute('data-motion', 'off');
  await page.getByRole('button', { name: 'Podešavanja izgleda' }).click();
  await expect(settings.getByRole('radio', { name: 'Isključene' })).toBeChecked();
  await settings.getByText('Uključene').click();
  await expect(html).toHaveAttribute('data-motion', 'on');
  expect(await drifts()).toBe(true);
});
