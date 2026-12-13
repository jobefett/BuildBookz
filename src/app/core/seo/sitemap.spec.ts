import { MAX_ENTRIES, robotsTxt, segment, sitemapXml } from './sitemap';

describe('robotsTxt', () => {
  it('allows crawling and points to the sitemap', () => {
    const text = robotsTxt('https://example.test');
    expect(text).toContain('User-agent: *');
    expect(text).toContain('Disallow: /auth/');
    expect(text).toContain('Sitemap: https://example.test/sitemap.xml');
  });
});

describe('sitemapXml', () => {
  it('lists every entry in both languages with hreflang alternates', () => {
    const xml = sitemapXml('https://example.test', [
      { path: '/' },
      { path: '/books/dune', lastModified: '2026-12-10T08:00:00Z' },
    ]);
    expect(xml.match(/<url>/g)).toHaveLength(4);
    expect(xml).toContain('<loc>https://example.test/sr/</loc>');
    expect(xml).toContain('<loc>https://example.test/en/books/dune</loc>');
    expect(xml).toContain('<lastmod>2026-12-10</lastmod>');
    expect(xml).toContain(
      '<xhtml:link rel="alternate" hreflang="x-default" href="https://example.test/sr/books/dune"/>',
    );
  });

  it('escapes XML and caps the number of entries', () => {
    const xml = sitemapXml('https://example.test', [{ path: '/u/a&b' }]);
    expect(xml).toContain('/u/a&amp;b');
    const many = Array.from({ length: MAX_ENTRIES + 5 }, (_, i) => ({ path: `/b/${i}` }));
    expect(sitemapXml('https://example.test', many).match(/<url>/g)).toHaveLength(MAX_ENTRIES * 2);
  });

  it('encodes path segments', () => {
    expect(segment('derviš i smrt')).toBe('dervi%C5%A1%20i%20smrt');
  });
});
