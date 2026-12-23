import { expect, test } from '@playwright/test';

import { openHydrated } from './support';

// Playwright hides scrollbars; with a real one 100vw is wider than the page
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('no page can be moved sideways', async ({ page, isMobile }) => {
  test.skip(isMobile, 'scrollbars on phones take no room');
  for (const path of ['/sr/', '/sr/books', '/sr/books/dune', '/sr/people', '/sr/trades']) {
    await openHydrated(page, path);
    const { bar, moved } = await page.evaluate(() => {
      window.scrollTo({ left: 100, behavior: 'instant' });
      return { bar: innerWidth - document.documentElement.clientWidth, moved: window.scrollX };
    });
    expect(bar, `${path} has a scrollbar`).toBeGreaterThan(0);
    expect(moved, path).toBe(0);
  }
});
