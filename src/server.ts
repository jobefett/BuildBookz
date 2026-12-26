import { isDevMode } from '@angular/core';
import {
  AngularNodeAppEngine,
  createNodeRequestHandler,
  isMainModule,
  writeResponseToNodeResponse,
} from '@angular/ssr/node';
import { createServerClient, parseCookieHeader, serializeCookieHeader } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';

import { LANG_COOKIE } from './app/core/i18n/locale';
import { SECURITY_HEADERS, contentSecurityPolicy } from './app/core/security/headers';

import {
  type AppRequestContext,
  type SessionUser,
  type SupabaseConfig,
  langPrefix,
  safeRedirectPath,
} from './app/core/supabase/request-context';
import {
  MAX_ENTRIES,
  STATIC_PATHS,
  type SitemapEntry,
  robotsTxt,
  segment,
  sitemapXml,
} from './app/core/seo/sitemap';

// Local development reads .env.local; on Vercel the variables come from the project settings.
try {
  process.loadEnvFile('.env.local');
} catch {
  // no .env.local: use the real environment
}

const supabaseConfig: SupabaseConfig | null =
  process.env['SUPABASE_URL'] && process.env['SUPABASE_PUBLISHABLE_KEY']
    ? { url: process.env['SUPABASE_URL'], publishableKey: process.env['SUPABASE_PUBLISHABLE_KEY'] }
    : null;
if (!supabaseConfig) {
  console.warn(
    'SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY are not set: the app runs without a database.',
  );
}

const browserDistFolder = join(import.meta.dirname, '../browser');

const app = express();
const angularApp = new AngularNodeAppEngine();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
  next();
});

/**
 * A Supabase client for one request: reads the auth cookies from the request and writes
 * refreshed ones to the response. `jar` always holds the latest cookie values.
 */
function supabaseFor(req: Request, res: Response, config: SupabaseConfig) {
  const jar = new Map(
    parseCookieHeader(req.headers.cookie ?? '')
      .filter((c) => c.name.startsWith('sb-'))
      .map((c) => [c.name, c.value ?? '']),
  );
  const supabase = createServerClient(config.url, config.publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (cookies, headers) => {
        for (const { name, value, options } of cookies) {
          res.appendHeader('Set-Cookie', serializeCookieHeader(name, value, options));
          if (value && options.maxAge !== 0) jar.set(name, value);
          else jar.delete(name);
        }
        for (const [key, value] of Object.entries(headers ?? {})) res.setHeader(key, value);
      },
    },
  });
  return { supabase, jar };
}

/** Verifies the session from the auth cookie (refreshing it when needed). */
async function resolveSession(req: Request, res: Response): Promise<AppRequestContext> {
  const guest: AppRequestContext = { supabase: supabaseConfig, cookies: [], user: null };
  if (!supabaseConfig || !req.headers.cookie?.includes('sb-')) return guest;

  const { supabase, jar } = supabaseFor(req, res, supabaseConfig);
  const { data, error } = await supabase.auth.getClaims();
  const claims = error ? null : data?.claims;
  const user: SessionUser | null = claims?.sub
    ? { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null }
    : null;
  return {
    supabase: supabaseConfig,
    cookies: user ? [...jar].map(([name, value]) => ({ name, value })) : [],
    user,
  };
}

/** English pages had addresses with /en; the same page is now without it. */
app.get(/^\/en(\/|$)/, (req, res) => {
  const rest = req.originalUrl.slice('/en'.length);
  res.redirect(301, safeRedirectPath(rest.startsWith('/') ? rest : `/${rest}`, '/'));
});

/**
 * A reader who picked Serbian gets it at the address without a language too. Not when a link of
 * this site led here: that is the reader going to the English home page. Other addresses say their
 * language themselves, so a shared link opens as it was sent. The dev server has one language.
 */
app.get('/', (req, res, next) => {
  const picked = parseCookieHeader(req.headers.cookie ?? '').find((c) => c.name === LANG_COOKIE);
  if (isDevMode() || picked?.value !== 'sr' || req.headers['sec-fetch-site'] === 'same-origin') {
    next();
    return;
  }
  res.setHeader('Cache-Control', 'private, no-store');
  res.redirect(302, `/sr${req.originalUrl}`);
});

/**
 * Email confirmation. The link of our own email (supabase/templates) brings `?token_hash=`: the
 * page /confirm asks for a click, because mail programs open links by themselves and the token
 * works once. Supabase's own email verifies the address first and brings `?code=` (PKCE), which
 * is exchanged for a session here; the reader continues to `next`.
 */
app.get('/auth/callback', async (req, res) => {
  const next = safeRedirectPath(req.query['next'], '/');
  const prefix = langPrefix(next);
  const token = req.query['token_hash'];
  if (typeof token === 'string' && token) {
    res.redirect(303, `${prefix}/confirm?token=${encodeURIComponent(token)}`);
    return;
  }
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : null;

  if (supabaseConfig && code) {
    const { supabase } = supabaseFor(req, res, supabaseConfig);
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      res.redirect(303, next);
      return;
    }
  }
  // The address is usually confirmed already (e.g. the link was opened in another browser),
  // so the reader only needs to sign in.
  res.redirect(303, `${prefix}/login?confirmed=${code ? 'other-browser' : 'failed'}`);
});

/** The site's own address as the visitor reached it (Vercel sits behind a proxy). */
function originOf(req: Request): string {
  const first = (value: string | string[] | undefined) =>
    (Array.isArray(value) ? value[0] : value)?.split(',')[0]?.trim();
  const proto = first(req.headers['x-forwarded-proto']) || req.protocol;
  const host = first(req.headers['x-forwarded-host']) || req.get('host');
  return `${proto}://${host}`;
}

app.get('/robots.txt', (req, res) => {
  res.type('text/plain').setHeader('Cache-Control', 'public, max-age=86400');
  res.send(robotsTxt(originOf(req)));
});

/** Every public page: the fixed ones, every book and every reader with a username. */
app.get('/sitemap.xml', async (req, res, next) => {
  try {
    const entries: SitemapEntry[] = STATIC_PATHS.map((path) => ({ path }));
    if (supabaseConfig) {
      const supabase = createClient(supabaseConfig.url, supabaseConfig.publishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const [books, readers] = await Promise.all([
        supabase.from('books').select('slug, updated_at').order('slug').limit(MAX_ENTRIES),
        supabase.from('reader_cards').select('username').order('username').limit(MAX_ENTRIES),
      ]);
      if (books.error || readers.error) throw books.error ?? readers.error;
      for (const book of books.data) {
        entries.push({ path: `/books/${segment(book.slug)}`, lastModified: book.updated_at });
      }
      for (const reader of readers.data) {
        if (reader.username) entries.push({ path: `/u/${segment(reader.username)}` });
      }
    }
    res.type('application/xml').setHeader('Cache-Control', 'public, max-age=3600');
    res.send(sitemapXml(originOf(req), entries));
  } catch (error) {
    next(error);
  }
});

/**
 * Serve static files from /browser
 */
app.use(
  express.static(browserDistFolder, {
    maxAge: '1y',
    index: false,
    redirect: false,
  }),
);

/**
 * Render the Angular app. Pages depend on the signed-in user, so they are never cached.
 */
app.use(async (req, res, next) => {
  try {
    const nonce = randomBytes(16).toString('base64');
    const context: AppRequestContext = {
      ...(await resolveSession(req, res)),
      origin: originOf(req),
      nonce,
    };
    const response = await angularApp.handle(req, context);
    if (!response) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader(
      'Content-Security-Policy',
      contentSecurityPolicy({ nonce, supabaseUrl: supabaseConfig?.url ?? null }),
    );
    await writeResponseToNodeResponse(response, res);
  } catch (error) {
    next(error);
  }
});

/** Errors are logged on the server; the visitor gets a plain page without details. */
app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
  console.error(error);
  if (res.headersSent) {
    next(error);
    return;
  }
  res.status(500).type('text/plain').send('Internal Server Error');
});

/**
 * Start the server if this module is the main entry point, or it is ran via PM2.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4000.
 */
if (isMainModule(import.meta.url) || process.env['pm_id']) {
  const port = process.env['PORT'] || 4000;
  app.listen(port, (error) => {
    if (error) {
      throw error;
    }

    console.log(`Node Express server listening on http://localhost:${port}`);
  });
}

/**
 * Request handler used by the Angular CLI (for dev-server and during build) or Firebase Cloud Functions.
 */
export const reqHandler = createNodeRequestHandler(app);
