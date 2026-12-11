import { type Page, expect } from '@playwright/test';

/** Local-only accounts from supabase/seed.sql. */
export const SEED_PASSWORD = 'buildbookz-dev';
export const MAILPIT = 'http://127.0.0.1:54324';

/**
 * Opens a page and waits until the browser app has taken it over. Today only the root
 * component is hydrated, so the page is rendered again in the browser once its lazy chunk
 * has loaded; a click or key press before that is lost.
 */
export async function openPage(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
}

export async function signIn(page: Page, email: string, password = SEED_PASSWORD): Promise<void> {
  await openPage(page, '/sr/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Lozinka', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Prijavi se' }).last().click();
  await expect(page).toHaveURL(/\/sr\/?$/);
}

/** Waits for the newest email to `to` in the local Mailpit inbox and returns its first link. */
export async function confirmationLink(to: string): Promise<string> {
  for (let attempt = 0; attempt < 30; attempt++) {
    const list = (await (
      await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)
    ).json()) as {
      messages: { ID: string }[];
    };
    const id = list.messages[0]?.ID;
    if (id) {
      const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
        Text: string;
      };
      const link = /https?:\/\/\S+verify\S+/.exec(message.Text)?.[0];
      if (link) return link.replace(/&amp;/g, '&');
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`No confirmation email for ${to}`);
}
