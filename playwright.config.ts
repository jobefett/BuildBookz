import { defineConfig, devices } from '@playwright/test';

/** E2E tests run against the production SSR build (both locales) served by the Express server. */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4000',
    trace: 'on-first-retry',
    // Tests do not depend on Cloudflare's check for bots and the list of leaked passwords: the
    // browser does not find them, as behind a blocker. A test that needs an answer gives it with
    // page.route() (which is not used for every page, because it turns the browser's cache off).
    launchOptions: {
      args: [
        '--host-resolver-rules=MAP challenges.cloudflare.com ~NOTFOUND, MAP api.pwnedpasswords.com ~NOTFOUND',
      ],
    },
    // The guide invites every new guest on the home page; tests start as visitors who closed it
    // (e2e/guide.spec.ts starts without it).
    storageState: {
      cookies: [],
      origins: [
        { origin: 'http://localhost:4000', localStorage: [{ name: 'bb-guide', value: 'closed' }] },
      ],
    },
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    // Tests with @once in their name check something no screen changes (addresses, headers, the
    // server's HTML, what is stored) or only a computer has, so the phone leaves them out.
    { name: 'mobile', use: { ...devices['Pixel 7'] }, grepInvert: /@once/ },
  ],
  webServer: {
    command: 'npm run serve:ssr:bookz',
    url: 'http://localhost:4000/sr/',
    reuseExistingServer: !process.env['CI'],
  },
});
