import { expect, test } from '@playwright/test';

test('Serbian home page renders on the server', async ({ page }) => {
  await page.goto('/sr/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Podeli svoje knjige');
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr-Latn');
});

test('English home page renders on the server', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Share your books');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('the language switch keeps the page', async ({ page }) => {
  await page.goto('/sr/u/boban');
  await page.getByRole('button', { name: 'Meni' }).first().click();
  await page.locator('a[hreflang="en"]:visible').click();
  await expect(page).toHaveURL(/\/en\/u\/boban$/);
  await expect(page.getByText('reviews').first()).toBeVisible();
});
