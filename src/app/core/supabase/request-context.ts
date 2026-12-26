/**
 * Data the SSR server (src/server.ts) hands to the Angular app for one request
 * through the REQUEST_CONTEXT token. Never sent to the browser as a whole.
 */
export interface SupabaseConfig {
  url: string;
  publishableKey: string;
}

export interface SessionUser {
  id: string;
  email: string | null;
}

export interface AppRequestContext {
  supabase: SupabaseConfig | null;
  /** Supabase auth cookies after the server refreshed the session (if it had to). */
  cookies: { name: string; value: string }[];
  /** The user verified on the server from the auth cookie, or null for a guest. */
  user: SessionUser | null;
  /**
   * The site's address as the visitor reached it ("https://buildbookz.com"). Behind
   * Vercel's proxy Angular's own request URL says http, so the server works it out from the
   * forwarded headers.
   */
  origin?: string;
  /**
   * This response's Content-Security-Policy nonce. Angular writes it on its inline scripts
   * (event replay, critical CSS loader) through CSP_NONCE (app.config.server.ts).
   */
  nonce?: string;
}

export function isAppRequestContext(value: unknown): value is AppRequestContext {
  return typeof value === 'object' && value !== null && 'cookies' in value && 'user' in value;
}

/**
 * Only paths on this site are allowed as redirect targets (never "//host" or "/\host").
 * Control characters are refused too: browsers drop tabs and line breaks from URLs, so
 * "/\t/host" would become "//host".
 * Serbian paths start with the language ("/sr/…"), English ones and the dev server have none.
 */
export function safeRedirectPath(value: unknown, fallback: string): string {
  return typeof value === 'string' &&
    /^\/(?![/\\])/.test(value) &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : fallback;
}

/** The language prefix of a path: "/sr", or "" for English and on the dev server. */
export function langPrefix(path: string): string {
  return /^\/sr(\/|$)/.exec(path)?.[0].replace(/\/$/, '') ?? '';
}
