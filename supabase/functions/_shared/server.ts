/** What every Edge Function of the site needs: who asks, how it answers, and the database. */
import { createClient } from 'npm:@supabase/supabase-js@2';

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';

/**
 * The site's address. After a move to another domain: change it here and deploy, or set the
 * functions' secret SITE_URL.
 */
export const SITE_URL = Deno.env.get('SITE_URL') || 'https://buildbookz.com';

/** The browser calls the functions from the app's own origin (local dev, Vercel). */
export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

/** The database with the service role: it goes past RLS. */
export const admin = createClient(SUPABASE_URL, secretKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

/** The caller's id, when their access token is valid (signature and expiry, Supabase Auth). */
export async function readerOf(request: Request): Promise<string | null> {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getClaims(token);
  return !error && data?.claims?.role === 'authenticated' ? (data.claims.sub ?? null) : null;
}

/** New projects expose `SUPABASE_SECRET_KEYS` (JSON); older ones the service role JWT. */
function secretKey(): string {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS');
  if (keys) {
    try {
      const parsed = JSON.parse(keys) as Record<string, string>;
      const first = parsed['default'] ?? Object.values(parsed)[0];
      if (first) return first;
    } catch {
      // fall through to the legacy key
    }
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
}
