import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Seo, pathOf, siteOrigin } from './seo';

describe('pathOf', () => {
  it('drops query, fragment and trailing slashes', () => {
    expect(pathOf('/books/dune?tab=owners#x')).toBe('/books/dune');
    expect(pathOf('/stats/')).toBe('/stats');
    expect(pathOf('/')).toBe('/');
    expect(pathOf('/?q=a')).toBe('/');
  });
});

describe('siteOrigin', () => {
  it("prefers the server's origin over the page's own", () => {
    const context = { supabase: null, cookies: [], user: null, origin: 'https://example.test' };
    expect(siteOrigin(context, 'http://example.test')).toBe('https://example.test');
    expect(siteOrigin({ ...context, origin: undefined }, 'http://x.test')).toBe('http://x.test');
    expect(siteOrigin(null, 'http://x.test')).toBe('http://x.test');
  });
});

describe('Seo', () => {
  function setup() {
    const seo = TestBed.inject(Seo);
    const head = TestBed.inject(DOCUMENT).head;
    const meta = (key: string) =>
      head.querySelector(`meta[name="${key}"], meta[property="${key}"]`)?.getAttribute('content');
    const link = (selector: string) => head.querySelector(selector)?.getAttribute('href');
    return { seo, meta, link };
  }

  it('sets description, Open Graph, canonical and language links', () => {
    const { seo, meta, link } = setup();
    seo.navigated('/books/dune?tab=owners', {
      title: 'Dina · BuildBookz',
      description: 'O Dini',
      image: 'https://covers.openlibrary.org/b/id/1-L.jpg',
      type: 'book',
    });
    const origin = location.origin;
    expect(document.title).toBe('Dina · BuildBookz');
    expect(meta('description')).toBe('O Dini');
    expect(meta('og:type')).toBe('book');
    expect(meta('og:image')).toBe('https://covers.openlibrary.org/b/id/1-L.jpg');
    expect(meta('og:image:width')).toBeUndefined();
    expect(meta('twitter:card')).toBe('summary');
    expect(meta('robots')).toBeUndefined();
    expect(link('link[rel="canonical"]')).toBe(`${origin}/sr/books/dune`);
    expect(link('link[hreflang="en"]')).toBe(`${origin}/en/books/dune`);
    expect(link('link[hreflang="x-default"]')).toBe(`${origin}/sr/books/dune`);
  });

  it('uses the site image without a https image and keeps noindex pages out', () => {
    const { seo, meta, link } = setup();
    seo.navigated('/books/dune', { title: 'Dina', description: 'O Dini' });
    seo.set({ title: 'Prijava', description: 'Prijava', image: 'http://insecure', noindex: true });
    expect(meta('og:image')).toBe(`${location.origin}/sr/og.png`);
    expect(meta('og:image:width')).toBe('1200');
    expect(meta('robots')).toBe('noindex');
    expect(link('link[rel="canonical"]')).toBeUndefined();
    expect(link('link[hreflang="sr"]')).toBeUndefined();
  });
});
