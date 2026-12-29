import { DOCUMENT, Injectable, inject } from '@angular/core';
import { isAuthSessionMissingError } from '@supabase/supabase-js';

import { type AppLang, injectLang } from '../i18n/locale';
import { Supabase } from '../supabase/supabase';
import { Auth } from './auth';
import { isLeaked } from './leaked';

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'wrong_password'
  | 'email_not_confirmed'
  | 'otp_expired'
  | 'rate_limited'
  | 'email_too_soon'
  | 'emails_paused'
  | 'weak_password'
  | 'leaked_password'
  | 'same_password'
  | 'address_refused'
  | 'not_human'
  | 'unavailable'
  | 'unknown';

/**
 * The token of `bb-human-check`. It is good for one request, so it is asked for when the request is
 * about to leave, not for one that this service refuses itself.
 */
export type AskHuman = () => Promise<string | undefined> | undefined;

export type AuthResult = { ok: true } | { ok: false; code: AuthErrorCode };

export interface AccountDetails {
  email: string;
  /** The address that waits until the links sent to both addresses are opened. */
  newEmail: string | null;
  /** The language of the emails about the account (supabase/templates). */
  lang: AppLang;
}

/** What goes with the account; the dialog that deletes it says so. */
export interface Belongings {
  owned: number;
  wished: number;
  reviews: number;
  /** Accepted trades that nobody has finished. */
  agreed: number;
}

const OK: AuthResult = { ok: true };
const refused = (code: AuthErrorCode): AuthResult => ({ ok: false, code });

/**
 * Everything about the account that has a form: signing in and up, the links of the emails, a new
 * password or address, and deleting it. Only lazy pages use it, so it stays out of the first load
 * (who is signed in is in `Auth`).
 */
@Injectable({ providedIn: 'root' })
export class Account {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);
  private readonly document = inject(DOCUMENT);
  private readonly lang = injectLang();
  /** The link of "Forgot your password?" that has already signed in. */
  private usedLink: string | undefined;

  // ---------- signing in and up ----------

  async signIn(email: string, password: string, human?: AskHuman): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
      options: { captchaToken: await human?.() },
    });
    if (error) return authError(error);
    await this.auth.signedInAs(data.user);
    return OK;
  }

  /**
   * Creates the account; the reader confirms the email address before the first sign-in.
   * An address that already has an account gets the same answer (no account enumeration).
   * `typed` is the username as the reader typed it, which becomes their display name.
   */
  async signUp(
    email: string,
    password: string,
    username: string,
    typed: string,
    human?: AskHuman,
  ): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    if (await isLeaked(password)) return refused('leaked_password');
    const { error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: signUpMetadata(username, typed, this.lang),
        emailRedirectTo: this.callbackUrl(),
        captchaToken: await human?.(),
      },
    });
    return error && error.code !== 'user_already_exists' ? authError(error) : OK;
  }

  async resendConfirmation(email: string, human?: AskHuman): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { error } = await client.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: this.callbackUrl(), captchaToken: await human?.() },
    });
    return error ? authError(error) : OK;
  }

  /** The link of the confirmation email, on whichever device it was opened; also signs in. */
  async confirmEmail(tokenHash: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    if (error) return authError(error);
    if (data.user) await this.auth.signedInAs(data.user);
    return OK;
  }

  // ---------- the password ----------

  /** The answer is the same for an address without an account. */
  async askForPassword(email: string, human?: AskHuman): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo: this.page('new-password'),
      captchaToken: await human?.(),
    });
    return error ? authError(error) : OK;
  }

  /**
   * The new password from the page the link of the email opens. The link works once and signs in,
   * so it is used only when there is a password to save; a second try goes on from that session.
   */
  async resetPassword(tokenHash: string, password: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    if (await isLeaked(password)) return refused('leaked_password');
    if (this.usedLink !== tokenHash) {
      const { data, error } = await client.auth.verifyOtp({
        token_hash: tokenHash,
        type: 'recovery',
      });
      if (error) return authError(error);
      this.usedLink = tokenHash;
      if (data.user) await this.auth.signedInAs(data.user);
    }
    // the server does not ask for the old password after such a link
    const { error } = await client.auth.updateUser({ password });
    return error ? authError(error) : OK;
  }

  /** Signs out every other device. */
  async changePassword(current: string, password: string, human?: AskHuman): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    if (await isLeaked(password)) return refused('leaked_password');
    // asked in every session, also in one that began with the link of an email
    const again = await this.signInAgain(current, human);
    if (!again.ok) return again;
    const { error } = await client.auth.updateUser({ password, current_password: current });
    return error ? authError(error) : OK;
  }

  // ---------- the address and the emails ----------

  /**
   * Asks the server: another device may have changed something. Null when it ended this session (a
   * new password does). The browser's client drops such a session by itself, so the server does not
   * answer.
   */
  details(): Promise<AccountDetails | null> {
    return this.supabase.cached('account', async () => {
      const client = this.supabase.client;
      if (!client) throw new Error('unavailable');
      const { data, error } = await client.auth.getUser();
      if (error) {
        if (this.supabase.isServer || !isAuthSessionMissingError(error)) throw error;
        return null;
      }
      return {
        email: data.user.email ?? '',
        newEmail: data.user.new_email || null,
        lang: data.user.user_metadata['lang'] === 'sr' ? 'sr' : 'en',
      };
    });
  }

  /** Sends a link to the old and to the new address; the change waits for both. */
  async changeEmail(email: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { error } = await client.auth.updateUser(
      { email },
      { emailRedirectTo: this.page('confirm-email') },
    );
    return error ? authError(error) : OK;
  }

  /** One of the two links. `done` is false while the other address has not confirmed. */
  async confirmChange(tokenHash: string): Promise<AuthResult & { done?: boolean }> {
    const client = this.supabase.client;
    if (!client) return refused('unavailable');
    const { data, error } = await client.auth.verifyOtp({
      token_hash: tokenHash,
      type: 'email_change',
    });
    if (error) return authError(error);
    if (data.user) await this.auth.signedInAs(data.user);
    return { ok: true, done: data.user !== null };
  }

  async setEmailLang(lang: AppLang): Promise<boolean> {
    const result = await this.supabase.client?.auth.updateUser({ data: { lang } });
    return !!result && !result.error;
  }

  // ---------- the end ----------

  async belongings(): Promise<Belongings> {
    const me = this.auth.user()?.id ?? '';
    const db = this.supabase.db;
    const only = { count: 'exact', head: true } as const;
    const shelf = () => db.from('user_books').select('book_id', only).eq('user_id', me);
    const answers = await Promise.all([
      shelf().eq('status', 'owned'),
      shelf().eq('status', 'wishlist'),
      db.from('reviews').select('book_id', only).eq('user_id', me),
      // the database shows a reader only their own trades
      db.from('trade_requests').select('id', only).eq('status', 'accepted'),
    ]);
    const [owned, wished, reviews, agreed] = answers.map(({ count, error }) => {
      if (error || count === null) throw new Error('not counted', { cause: error });
      return count;
    });
    return { owned, wished, reviews, agreed };
  }

  /**
   * Deletes the account for good. The database asks for a sign-in of the last few minutes, so the
   * password signs in once more, and for the picture to be gone: only the Storage API removes it.
   */
  async delete(password: string, human?: AskHuman): Promise<AuthResult> {
    const client = this.supabase.client;
    const user = this.auth.user();
    if (!client || !user) return refused('unavailable');
    const again = await this.signInAgain(password, human);
    if (!again.ok) return again;

    const pictures = client.storage.from('avatars');
    const { data: files } = await pictures.list(user.id);
    if (files?.length) await pictures.remove(files.map((file) => `${user.id}/${file.name}`));

    const { error } = await client.rpc('delete_account');
    if (error) return refused('unknown');
    // the session that is left on this device
    await client.auth.signOut({ scope: 'local' });
    this.auth.user.set(null);
    return OK;
  }

  /** Whether the reader at the keyboard knows the password. */
  private async signInAgain(password: string, human?: AskHuman): Promise<AuthResult> {
    // the address of this moment: it may have been changed on another device
    const user = (await this.supabase.client?.auth.getUser())?.data.user;
    if (!user?.email) return refused('unavailable');
    const result = await this.signIn(user.email, password, human);
    const wrong = !result.ok && result.code === 'invalid_credentials';
    return wrong ? refused('wrong_password') : result;
  }

  /** After confirming the email, the reader lands on the home page of this language build. */
  private callbackUrl(): string {
    const home = new URL(this.document.baseURI);
    return `${home.origin}/auth/callback?next=${encodeURIComponent(home.pathname)}`;
  }

  /** A page in this language, for the link of an email. */
  private page(path: string): string {
    return new URL(path, this.document.baseURI).href;
  }
}

/** What the pages can tell the reader about an answer of Supabase Auth. */
export function authError(error: { code?: string; message?: string }): {
  ok: false;
  code: AuthErrorCode;
} {
  // one code for two things: this address had an email less than a minute ago (the message says
  // how many seconds are left), or the site has sent as many as it may in an hour
  if (error.code === 'over_email_send_rate_limit') {
    const soon = /after \d+ second/.test(error.message ?? '');
    return { ok: false, code: soon ? 'email_too_soon' : 'emails_paused' };
  }
  return { ok: false, code: CODES[error.code ?? ''] ?? 'unknown' };
}

const CODES: Record<string, AuthErrorCode> = {
  invalid_credentials: 'invalid_credentials',
  current_password_invalid: 'wrong_password',
  current_password_required: 'wrong_password',
  email_not_confirmed: 'email_not_confirmed',
  otp_expired: 'otp_expired',
  weak_password: 'weak_password',
  same_password: 'same_password',
  email_exists: 'address_refused',
  email_address_invalid: 'address_refused',
  captcha_failed: 'not_human',
  over_request_rate_limit: 'rate_limited',
};

/**
 * Sign-up metadata for handle_new_user(): the username stays lower case (it is the unique handle
 * and the profile address), the display name keeps the case the reader typed ("Boban"). `lang` is
 * the language of the emails (supabase/templates).
 */
export function signUpMetadata(
  username: string,
  typed: string,
  lang: AppLang,
): { username: string; display_name: string; lang: AppLang } {
  return { username, display_name: typed.trim() || username, lang };
}
