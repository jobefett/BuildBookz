import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

/** On narrow screens the menu is a drawer behind the "Meni" button. */
async function openMenu(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) await page.getByRole('button', { name: 'Meni' }).first().click();
}

const nav = (page: Page) => page.getByRole('navigation', { name: 'Glavna navigacija' });

test('a guest sees the public menu groups and a note about the rest', async ({
  page,
  isMobile,
}) => {
  await openHydrated(page, '/sr/');
  await openMenu(page, isMobile);
  const menu = nav(page);
  await expect(menu.locator('summary')).toHaveText([/Istraži/, /Društvo/]);
  await expect(menu.getByText('Posle prijave ovde su i tvoja biblioteka')).toBeVisible();

  // a closed group opens on click; its page then keeps it open
  await menu.locator('summary', { hasText: 'Istraži' }).click();
  await menu.getByRole('link', { name: 'Statistika' }).click();
  await expect(page).toHaveURL(/\/sr\/stats$/);
  await openMenu(page, isMobile);
  await expect(menu.getByRole('link', { name: 'Statistika' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(menu.locator('details', { hasText: 'Istraži' })).toHaveAttribute('open', '');
});

test('a book opened from the library leads back to it, and the menu stays there', async ({
  page,
  isMobile,
}) => {
  await signIn(page, 'boban@example.test');
  await openMenu(page, isMobile);
  await expect(nav(page).locator('summary')).toHaveText([/Istraži/, /Moje/, /Društvo/]);

  await openHydrated(page, '/sr/library');
  await page.getByRole('main').locator('a[href="/sr/books/dune"]').first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  const back = page.getByRole('link', { name: 'Nazad: Moja biblioteka' });
  await expect(back).toBeVisible();
  await openMenu(page, isMobile);
  await expect(nav(page).getByRole('link', { name: 'Moja biblioteka' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  if (isMobile) await page.keyboard.press('Escape');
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
