import {
  Injectable,
  PLATFORM_ID,
  REQUEST_CONTEXT,
  TransferState,
  inject,
  makeStateKey,
} from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { createBrowserClient, createServerClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.types';
import {
  type AppRequestContext,
  type SessionUser,
  type SupabaseConfig,
  isAppRequestContext,
} from './request-context';

export type Db = SupabaseClient<Database>;

const CONFIG_KEY = makeStateKey<SupabaseConfig | null>('supabase.config');
const USER_KEY = makeStateKey<SessionUser | null>('supabase.user');

/**
 * The Supabase client for the current platform.
 * Server: built from the request's (already verified) auth cookies, read-only.
 * Browser: keeps the session in cookies, so the next server render sees it too.
 * The public URL and key travel from the server to the browser through TransferState.
 */
@Injectable({ providedIn: 'root' })
export class Supabase {
  private readonly state = inject(TransferState);
  private readonly server = isPlatformServer(inject(PLATFORM_ID));
  private readonly context: AppRequestContext | null = this.server
    ? readContext(inject(REQUEST_CONTEXT, { optional: true }))
    : null;

  readonly config: SupabaseConfig | null = this.server
    ? (this.context?.supabase ?? null)
    : this.state.get(CONFIG_KEY, null);

  /** The user verified by the server for this page load (browser: the value the server saw). */
  readonly initialUser: SessionUser | null = this.server
    ? (this.context?.user ?? null)
    : this.state.get(USER_KEY, null);

  /** Null when the app runs without a database (e.g. build-time route extraction). */
  readonly client: Db | null = this.createClient();

  constructor() {
    if (this.server) {
      this.state.set(CONFIG_KEY, this.config);
      this.state.set(USER_KEY, this.initialUser);
    }
  }

  /** The client, or an error when the database is not configured. */
  get db(): Db {
    if (!this.client) throw new Error('Supabase is not configured');
    return this.client;
  }

  get isServer(): boolean {
    return this.server;
  }

  /**
   * Runs a query once per page load: the server stores the result in TransferState and the
   * browser reuses it during hydration instead of asking the database again.
   */
  async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const stateKey = makeStateKey<T>(`q.${key}`);
    if (!this.server && this.state.hasKey(stateKey)) {
      const value = this.state.get(stateKey, null) as T;
      this.state.remove(stateKey);
      return value;
    }
    const value = await load();
    if (this.server) this.state.set(stateKey, value);
    return value;
  }

  /** Public URL of a file in a public storage bucket. */
  publicUrl(bucket: string, path: string): string {
    return this.db.storage.from(bucket).getPublicUrl(path).data.publicUrl;
  }

  private createClient(): Db | null {
    if (!this.config) return null;
    const { url, publishableKey } = this.config;
    if (!this.server) return createBrowserClient<Database>(url, publishableKey);

    const cookies = this.context?.cookies ?? [];
    return createServerClient<Database>(url, publishableKey, {
      cookies: {
        getAll: () => cookies,
        // The Express server already refreshed and wrote the cookies.
        setAll: () => undefined,
      },
    });
  }
}

function readContext(value: unknown): AppRequestContext | null {
  return isAppRequestContext(value) ? value : null;
}
