import {
  Injectable,
  PendingTasks,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';

import type { Tables } from '../supabase/database.types';
import type { SessionUser } from '../supabase/request-context';
import { Supabase } from '../supabase/supabase';

export type Profile = Tables<'profiles'>;

/**
 * The signed-in reader and their profile.
 * The server decides the initial user (verified from the auth cookie); in the browser the
 * Supabase client keeps it current (sign-in, sign-out, token refresh, other tabs).
 * Signing in and everything else that has a form is in `Account`, outside the first load.
 */
@Injectable({ providedIn: 'root' })
export class Auth {
  private readonly supabase = inject(Supabase);
  private readonly pendingTasks = inject(PendingTasks);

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

  /** After a password or the link of an email started a session. */
  async signedInAs(user: { id: string; email?: string }): Promise<void> {
    this.user.set({ id: user.id, email: user.email ?? null });
    await this.loadProfile();
  }

  async signOut(): Promise<void> {
    await this.supabase.client?.auth.signOut();
    this.user.set(null);
  }
}
