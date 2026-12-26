import {
  DOCUMENT,
  Injectable,
  PendingTasks,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import { type AppLang, injectLang } from '../i18n/locale';
import type { Tables } from '../supabase/database.types';
import type { SessionUser } from '../supabase/request-context';
import { Supabase } from '../supabase/supabase';

export type Profile = Tables<'profiles'>;

export type AuthErrorCode =
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'otp_expired'
  | 'rate_limited'
  | 'weak_password'
  | 'unavailable'
  | 'unknown';

export type AuthResult = { ok: true } | { ok: false; code: AuthErrorCode };

const OK: AuthResult = { ok: true };

/**
 * The signed-in reader and their profile.
 * The server decides the initial user (verified from the auth cookie); in the browser the
 * Supabase client keeps it current (sign-in, sign-out, token refresh, other tabs).
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly supabase = inject(Supabase);
  private readonly pendingTasks = inject(PendingTasks);
  private readonly document = inject(DOCUMENT);
  private readonly lang = injectLang();

  readonly user = signal<SessionUser | null>(this.supabase.initialUser);
  readonly profile = signal<Profile | null>(null);
  readonly signedIn = computed(() => this.user() !== null);

  private profileUserId: string | null | undefined = undefined;
  private profileRequest: Promise<Profile | null> = Promise.resolve(null);

  constructor() {
    const client = this.supabase.client;
    if (client && !this.supabase.isServer) {
      client.auth.onAuthStateChange((_event, session) => {
        const next = session?.user
          ? { id: session.user.id, email: session.user.email ?? null }
          : null;
        if (next?.id !== this.user()?.id) this.user.set(next);
      });
    }
    effect(() => {
      this.user();
      untracked(() => void this.loadProfile());
    });
  }

  /** The current reader's profile (loaded once per user; the server waits for it). */
  loadProfile(): Promise<Profile | null> {
    const userId = this.user()?.id ?? null;
    if (userId === this.profileUserId) return this.profileRequest;

    this.profileUserId = userId;
    this.profile.set(null);
    this.profileRequest = userId ? this.fetchProfile(userId) : Promise.resolve(null);
    return this.profileRequest;
  }

  private async fetchProfile(userId: string): Promise<Profile | null> {
    // the server waits for this request before it sends the page
    const done = this.pendingTasks.add();
    try {
      const profile = await this.supabase.cached(`me.${userId}`, async () => {
        const { data } = await this.supabase.db
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        return data;
      });
      if (this.profileUserId === userId) this.profile.set(profile);
      return profile;
    } catch {
      return null;
    } finally {
      done();
    }
  }

  /** After the reader saved their profile. */
  setProfile(profile: Profile): void {
    if (profile.id !== this.user()?.id) return;
    this.profileRequest = Promise.resolve(profile);
    this.profile.set(profile);
  }

  async signIn(email: string, password: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    if (error) return { ok: false, code: mapError(error.code) };
    this.user.set({ id: data.user.id, email: data.user.email ?? null });
    await this.loadProfile();
    return OK;
  }

  /**
   * Creates the account; the reader confirms the email address before the first sign-in.
   * An address that already has an account gets the same answer (no account enumeration).
   */
  /** `typed` is the username as the reader typed it, which becomes their display name. */
  async signUp(
    email: string,
    password: string,
    username: string,
    typed: string,
  ): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return { ok: false, code: 'unavailable' };
    const { error } = await client.auth.signUp({
      email,
      password,
      options: {
        data: signUpMetadata(username, typed, this.lang),
        emailRedirectTo: this.callbackUrl(),
      },
    });
    if (error && error.code !== 'user_already_exists')
      return { ok: false, code: mapError(error.code) };
    return OK;
  }

  async resendConfirmation(email: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return { ok: false, code: 'unavailable' };
    const { error } = await client.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: this.callbackUrl() },
    });
    return error ? { ok: false, code: mapError(error.code) } : OK;
  }

  /** The link of the confirmation email, on whichever device it was opened; also signs in. */
  async confirmEmail(tokenHash: string): Promise<AuthResult> {
    const client = this.supabase.client;
    if (!client) return { ok: false, code: 'unavailable' };
    const { data, error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    if (error) return { ok: false, code: mapError(error.code) };
    if (data.user) this.user.set({ id: data.user.id, email: data.user.email ?? null });
    await this.loadProfile();
    return OK;
  }

  async signOut(): Promise<void> {
    await this.supabase.client?.auth.signOut();
    this.user.set(null);
  }

  /** After confirming the email, the reader lands on the home page of this language build. */
  private callbackUrl(): string {
    const home = new URL(this.document.baseURI);
    return `${home.origin}/auth/callback?next=${encodeURIComponent(home.pathname)}`;
  }
}

function mapError(code: string | undefined): AuthErrorCode {
  switch (code) {
    case 'invalid_credentials':
    case 'email_not_confirmed':
    case 'otp_expired':
    case 'weak_password':
      return code;
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'rate_limited';
    default:
      return 'unknown';
  }
}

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
