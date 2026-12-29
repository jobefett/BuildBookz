import { type Page, expect } from '@playwright/test';

/** Local-only accounts from supabase/seed.sql. */
export const SEED_PASSWORD = 'buildbookz-dev';
export const MAILPIT = 'http://127.0.0.1:54324';

/**
 * Opens a page and waits until Angular has hydrated it (it then removes the `ngh` markers of
 * the server-rendered HTML). Typing or submitting earlier is lost: text is reset, and a form
 * submitted before hydration reloads the page (a known limit of hydration).
 */
export async function openHydrated(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => !document.querySelector('[ngh]'));
}

export async function signIn(page: Page, email: string, password = SEED_PASSWORD): Promise<void> {
  await openHydrated(page, '/sr/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Lozinka', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Prijavi se' }).last().click();
  await expect(page).toHaveURL(/\/sr\/?$/);
}

interface Email {
  subject: string;
  /** The address of the button. */
  link: string;
}

/** Waits for the newest email to `to` with this subject in the local Mailpit inbox. */
export async function emailTo(to: string, wanted: string): Promise<Email> {
  const query = encodeURIComponent(`to:${to} subject:"${wanted}"`);
  for (let attempt = 0; attempt < 60; attempt++) {
    const found = await fetch(`${MAILPIT}/api/v1/search?query=${query}`);
    const { messages } = (await found.json()) as { messages: { ID: string }[] };
    if (messages[0]) {
      const message = await fetch(`${MAILPIT}/api/v1/message/${messages[0].ID}`);
      const { Subject, Text } = (await message.json()) as { Subject: string; Text: string };
      const link = /https?:\/\/[^\s)]+/.exec(Text)?.[0] ?? '';
      return { subject: Subject, link: link.replace(/&amp;/g, '&') };
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No email "${wanted}" for ${to}`);
}

export interface NewReader {
  id: string;
  username: string;
  email: string;
  password: string;
  /** The session of the sign-up, for asking Supabase directly. */
  token: string;
}

/** Asks the local Supabase as a browser would; the key is the public one. */
export async function supabase(path: string, init: RequestInit = {}, token?: string) {
  if (!process.env['SUPABASE_URL']) process.loadEnvFile('.env.local');
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? '';
  return fetch(`${process.env['SUPABASE_URL']}${path}`, {
    ...init,
    headers: {
      apikey: key,
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
      ...init.headers,
    },
  });
}

/**
 * A confirmed reader of this test alone, for tests that change or delete the account. The pages
 * of the sign-up are walked through in journey.spec.ts.
 */
export async function newReader(name: string, lang: 'sr' | 'en' = 'sr'): Promise<NewReader> {
  const username = `${name}.${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const email = `${username.replace('.', '')}@example.test`;
  const password = 'e2e-password-123';
  const back = encodeURIComponent('http://localhost:4000/auth/callback?next=%2Fsr%2F');
  await supabase(`/auth/v1/signup?redirect_to=${back}`, {
    method: 'POST',
    body: JSON.stringify({ email, password, data: { username, display_name: name, lang } }),
  });
  const { link } = await emailTo(
    email,
    lang === 'sr' ? 'Potvrdi email adresu' : 'Confirm your email address',
  );
  const answer = await supabase('/auth/v1/verify', {
    method: 'POST',
    body: JSON.stringify({
      type: 'email',
      token_hash: new URL(link).searchParams.get('token_hash'),
    }),
  });
  const { access_token: token, user } = (await answer.json()) as {
    access_token: string;
    user: { id: string };
  };
  return { id: user.id, username, email, password, token };
}

/** "Dodaj u biblioteku" asks which edition the reader has; they leave that for later. */
export async function chooseLater(page: Page): Promise<void> {
  const dialog = page.getByRole('dialog', { name: 'Koje izdanje imaš?' });
  await dialog.getByRole('button', { name: 'Izaberi izdanje kasnije' }).click();
  await expect(dialog).toHaveCount(0);
}

/**
 * Answers the Edge Function lookup-book, which runs neither in CI nor on every machine; by
 * default it knows no books and no editions.
 */
export async function stubLookup(
  page: Page,
  answers: Record<string, (body: Record<string, unknown>) => unknown> = {},
): Promise<void> {
  await page.route('**/functions/v1/lookup-book', async (route) => {
    const body = (route.request().postDataJSON() ?? {}) as Record<string, unknown>;
    const answer = answers[String(body['action'])]?.(body) ?? {
      ...{ results: [], hasMore: false, editions: [] },
      ...{ match: 'none', edition: null },
    };
    await route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*' } });
  });
}

/** Puts a book on the signed-in reader's shelf (or takes it off), whatever an earlier run left. */
export async function shelve(page: Page, slug: string, state: 'owned' | 'wishlist' | 'none') {
  await openHydrated(page, `/sr/books/${slug}`);
  const remove = page.getByRole('button', { name: 'Ukloni', exact: true });
  if (await remove.isVisible()) {
    await remove.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ukloni' }).click();
  }
  if (state === 'none') {
    await expect(page.getByRole('button', { name: 'Dodaj u biblioteku' })).toBeVisible();
  } else if (state === 'owned') {
    await page.getByRole('button', { name: 'Dodaj u biblioteku' }).click();
    await chooseLater(page);
    await expect(page.getByText('U tvojoj biblioteci', { exact: true })).toBeVisible();
  } else {
    await page.getByRole('button', { name: 'Želim je' }).click();
    await expect(page.getByText('Na listi želja', { exact: true })).toBeVisible();
  }
}

/** Every palette in both themes; a page opens in the first one. */
export const LOOKS = ['lampa', 'papir', 'mahovina'].flatMap((tone) =>
  ['light', 'dark'].map((theme) => ({ tone, theme })),
);

/**
 * Changes the look of an open page, as the settings do. Its colours flow into each other for about
 * a second; that is brought to its end at once (what a fading colour hands down fades in turn, so
 * until nothing does).
 */
export async function putOn(page: Page, look: (typeof LOOKS)[number]): Promise<void> {
  await page.evaluate((chosen) => {
    Object.assign(document.documentElement.dataset, chosen);
    const fading = () =>
      document
        .getAnimations()
        .filter((a) => a instanceof CSSTransition && a.playState === 'running');
    for (let left = fading(); left.length; left = fading()) left.forEach((a) => a.finish());
  }, look);
}
