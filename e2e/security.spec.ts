import { type Page, expect, test } from '@playwright/test';

import { openHydrated, signIn } from './support';

/**
 * Watches for Content-Security-Policy violations: console errors, and the page's own
 * `securitypolicyviolation` events (a blocked eval that the code catches logs nothing).
 * `check()` reads the current page's events; call it before leaving each page.
 */
async function watchCsp(page: Page) {
  const found: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
      found.push(message.text());
    }
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { __csp: seen });
    document.addEventListener('securitypolicyviolation', (e) =>
      seen.push(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`),
    );
  });
  return {
    found,
    check: async () => {
      found.push(...(await page.evaluate(() => (window as { __csp?: string[] }).__csp ?? [])));
    },
  };
}

test('pages and files carry the security headers', async ({ request }) => {
  const page = await request.get('/sr/books/dune');
  const headers = page.headers();
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+'/);
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-powered-by']).toBeUndefined();

  // a new nonce for every response, and Angular writes it on its inline scripts
  const nonce = /'nonce-([^']+)'/.exec(headers['content-security-policy'] ?? '')?.[1];
  const html = await page.text();
  expect(html).toContain(`nonce="${nonce}"`);
  const again = (await request.get('/sr/books/dune')).headers()['content-security-policy'];
  expect(again).not.toBe(headers['content-security-policy']);

  const file = await request.get('/favicon.ico');
  expect(file.headers()['x-content-type-options']).toBe('nosniff');
});

test('the email confirmation link never redirects to another site', async ({ request }) => {
  for (const next of ['//evil.example', '/\t/evil.example', 'https://evil.example']) {
    const response = await request.get(`/auth/callback?next=${encodeURIComponent(next)}`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(303);
    expect(response.headers()['location']).toMatch(/^\/[^/\\]/);
  }
});

test('a guest browses without CSP violations', async ({ page }) => {
  const csp = await watchCsp(page);
  for (const url of ['/sr/', '/sr/books/dune', '/en/search?q=dune', '/sr/u/boban', '/sr/books']) {
    await openHydrated(page, url);
    await csp.check();
  }
  // a click after hydration still works (event replay and the router are not blocked)
  await page.getByRole('link', { name: /Dina/ }).first().click();
  await expect(page).toHaveURL(/\/sr\/books\/dune$/);
  await csp.check();
  expect(csp.found).toEqual([]);
});

test('a reader works without CSP violations', async ({ page, isMobile }) => {
  const csp = await watchCsp(page);
  await signIn(page, isMobile ? 'nikolar@example.test' : 'milica@example.test');
  await csp.check();
  // every signed-in page also opens the Realtime websocket (connect-src)
  for (const url of [
    '/sr/library',
    '/sr/profile',
    '/sr/books/add',
    '/sr/similar',
    '/sr/messages',
  ]) {
    await openHydrated(page, url);
    await csp.check();
  }
  expect(csp.found).toEqual([]);
});
