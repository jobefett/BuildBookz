import { expect, test } from '@playwright/test';

test('Serbian home page renders on the server', async ({ page }) => {
  await page.goto('/sr/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Podeli svoje knjige');
  await expect(page.locator('html')).toHaveAttribute('lang', 'sr-Latn');
});

test('English home page renders on the server', async ({ page }) => {
  await page.goto('/en/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Share your books');
});
