/**
 * Security headers of the SSR server (src/server.ts). Pure functions, so they are unit-tested.
 *
 * Scripts: only our own files, the inline script Angular writes per request with the nonce
 * (event replay bootstrap) and the inline scripts that are the same in every page, by hash.
 * Styles allow inline `style` attributes and the `<style>` elements Angular adds at run time.
 */

/**
 * SHA-256 of the inline theme script in src/index.html (the text between `<script>` and
 * `</script>`, whitespace included). A unit test fails when the script changes without it.
 */
export const THEME_SCRIPT_HASH = 'sha256-7MPTdy7a/Bt29QNTyiG2h10/2OVOWWHBhvDxpEYhiPE=';

/**
 * SHA-256 of Angular's event replay contract, which the build writes into every page
 * (`@angular/core/event-dispatch-contract.min.js`). A unit test compares it with that file,
 * so an Angular update that changes it fails the tests instead of the site.
 */
export const EVENT_CONTRACT_HASH = 'sha256-VM2mZqyEQZoLzoTrp5EigFvzQ0+f1wSeBuoOn95WHCg=';

/**
 * SHA-256 of the script the SSR critical CSS inliner (Beasties) appends to switch the full
 * stylesheet on. It takes no nonce from Angular; the CSP e2e test catches a change.
 */
export const CSS_LOADER_HASH = 'sha256-LMY6wYoFV9I4wWzxaq1N/dTpl4iurQktw706UCHK3vM=';

/** Cloudflare's check for bots: its script and the frame it works in (shared/forms/human-check). */
const TURNSTILE = 'https://challenges.cloudflare.com';
/** Asked whether a new password has leaked (core/auth/leaked.ts). */
const LEAKED_PASSWORDS = 'https://api.pwnedpasswords.com';

export interface CspOptions {
  /** A fresh random value for every response (base64). */
  nonce: string;
  /** The Supabase project URL the browser talks to, or null without a database. */
  supabaseUrl: string | null;
}

export function contentSecurityPolicy({ nonce, supabaseUrl }: CspOptions): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : null;
  // Realtime is a websocket to the same host (wss for https, ws for a local http stack)
  const realtime = supabase ? supabase.replace(/^http/, 'ws') : null;
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': [
      "'self'",
      `'nonce-${nonce}'`,
      `'${THEME_SCRIPT_HASH}'`,
      `'${EVENT_CONTRACT_HASH}'`,
      `'${CSS_LOADER_HASH}'`,
      TURNSTILE,
    ],
    'frame-src': [TURNSTILE],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com'],
    // covers are hotlinked from Open Library (https only); avatars come from Supabase Storage; the avatar editor previews the picked file as a blob/data URL
    'img-src': ["'self'", 'data:', 'blob:', 'https:', ...(supabase ? [supabase] : [])],
    'connect-src': [
      "'self'",
      ...(supabase && realtime ? [supabase, realtime] : []),
      LEAKED_PASSWORDS,
    ],
    'object-src': ["'none'"],
    'base-uri': ["'self'"],
    'form-action': ["'self'"],
    'frame-ancestors': ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}

/** Headers for every response, pages and static files alike. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
