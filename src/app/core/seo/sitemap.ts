import { APP_LANGS, DEFAULT_LANG, langPath } from '../i18n/locale';

/** One page of the site, the same path in every language. */
export interface SitemapEntry {
  /** The path after the language ("/" for the home page, "/books/dune"). */
  path: string;
  /** ISO date of the last change, when known. */
  lastModified?: string | null;
}

/** Public pages that are not a book or a profile. */
export const STATIC_PATHS: readonly string[] = [
  '/',
  '/books',
  '/people',
  '/stats',
  '/privacy',
  '/terms',
];

/** A sitemap holds at most 50 000 addresses; each entry is listed once per language. */
export const MAX_ENTRIES = 25_000;

/** robots.txt: everything public may be crawled; pages for one reader say noindex themselves. */
export function robotsTxt(origin: string): string {
  return ['User-agent: *', 'Disallow: /auth/', '', `Sitemap: ${origin}/sitemap.xml`, ''].join('\n');
}

/**
 * sitemap.xml with every entry in both languages; each address names its translation
 * (`xhtml:link` hreflang), as the pages themselves do.
 */
export function sitemapXml(origin: string, entries: readonly SitemapEntry[]): string {
  const urls = entries.slice(0, MAX_ENTRIES).flatMap((entry) =>
    APP_LANGS.map((lang) => {
      const alternates = [...APP_LANGS, 'x-default' as const].map(
        (alt) =>
          `    <xhtml:link rel="alternate" hreflang="${alt}" href="${xml(
            `${origin}${langPath(alt === 'x-default' ? DEFAULT_LANG : alt)}${entry.path}`,
          )}"/>`,
      );
      const lastmod = entry.lastModified
        ? [`    <lastmod>${xml(entry.lastModified.slice(0, 10))}</lastmod>`]
        : [];
      return [
        '  <url>',
        `    <loc>${xml(`${origin}${langPath(lang)}${entry.path}`)}</loc>`,
        ...lastmod,
        ...alternates,
        '  </url>',
      ].join('\n');
    }),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

/** A path segment from the database (slug, username), safe inside a URL. */
export function segment(value: string): string {
  return encodeURIComponent(value);
}

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
