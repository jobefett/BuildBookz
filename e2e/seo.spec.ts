import { expect, test } from '@playwright/test';

/** What crawlers and link previews get: the server-rendered HTML, robots.txt and the sitemap. */

function attr(html: string, pattern: RegExp): string | undefined {
  return pattern.exec(html)?.[1];
}

test('a book page tells crawlers what it is, in both languages @once', async ({ request }) => {
  const html = await (await request.get('/en/books/dune')).text();
  expect(html).toContain('<html lang="en"');
  expect(attr(html, /<title>([^<]*)<\/title>/)).toBe('Dina · BuildBookz');
  expect(attr(html, /<meta name="description" content="([^"]*)"/)).toMatch(
    /^Dina \(Frank Herbert\) on BuildBookz/,
  );
  expect(attr(html, /<meta property="og:type" content="([^"]*)"/)).toBe('book');
  expect(attr(html, /<meta property="og:image" content="([^"]*)"/)).toMatch(/^https?:\/\//);
  expect(attr(html, /<link rel="canonical" href="([^"]*)"/)).toBe(
    'http://localhost:4000/en/books/dune',
  );
  expect(attr(html, /<link rel="alternate" hreflang="sr" href="([^"]*)"/)).toBe(
    'http://localhost:4000/sr/books/dune',
  );
  expect(html).not.toContain('name="robots"');
});

test('behind a proxy the addresses use its protocol (Vercel serves https) @once', async ({
  request,
}) => {
  const headers = { 'x-forwarded-proto': 'https' };
  const html = await (await request.get('/sr/books/dune', { headers })).text();
  expect(attr(html, /<link rel="canonical" href="([^"]*)"/)).toBe(
    'https://localhost:4000/sr/books/dune',
  );
  expect(attr(html, /<meta property="og:url" content="([^"]*)"/)).toBe(
    'https://localhost:4000/sr/books/dune',
  );
  const xml = await (await request.get('/sitemap.xml', { headers })).text();
  expect(xml).toContain('<loc>https://localhost:4000/sr/</loc>');
});

test('pages for one reader stay out of search engines @once', async ({ request }) => {
  for (const url of ['/sr/login', '/sr/search?q=dina', '/sr/no-such-page']) {
    const html = await (await request.get(url)).text();
    expect(html, url).toContain('<meta name="robots" content="noindex">');
    expect(html, url).not.toContain('rel="canonical"');
  }
});

test('robots.txt and the sitemap list the public pages @once', async ({ request }) => {
  const robots = await request.get('/robots.txt');
  expect(await robots.text()).toContain('Sitemap: http://localhost:4000/sitemap.xml');

  const sitemap = await request.get('/sitemap.xml');
  expect(sitemap.headers()['content-type']).toContain('application/xml');
  const xml = await sitemap.text();
  expect(xml).toContain('<loc>http://localhost:4000/sr/</loc>');
  expect(xml).toContain('<loc>http://localhost:4000/en/stats</loc>');
  expect(xml).toContain('<loc>http://localhost:4000/sr/books/dune</loc>');
  expect(xml).toContain('<loc>http://localhost:4000/en/u/boban</loc>');

  const image = await request.get('/sr/og.jpg');
  expect(image.headers()['content-type']).toBe('image/jpeg');
});
