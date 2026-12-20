import { TestBed } from '@angular/core/testing';

import { BookCover, type CoverBook, mediumCover } from './book-cover';

const BOOK: CoverBook = {
  id: 'b1',
  title: 'Dina',
  authors: ['Frank Herbert'],
  cover_url: 'https://covers.openlibrary.org/b/id/1-L.jpg',
};

describe('BookCover', () => {
  async function setup(book: CoverBook = BOOK) {
    const fixture = TestBed.createComponent(BookCover);
    fixture.componentRef.setInput('book', book);
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, host };
  }

  it('shows the medium cover image over the drawn one, the large one when asked', async () => {
    const { fixture, host } = await setup();
    expect(host.querySelector('img')?.getAttribute('src')).toBe(
      'https://covers.openlibrary.org/b/id/1-M.jpg',
    );
    expect(host.querySelector('.drawn')?.textContent).toContain('Dina');
    fixture.componentRef.setInput('large', true);
    await fixture.whenStable();
    expect(host.querySelector('img')?.getAttribute('src')).toBe(BOOK.cover_url);
  });

  it('only shrinks Open Library cover URLs', () => {
    expect(mediumCover('https://covers.openlibrary.org/b/olid/OL1M-L.jpg')).toBe(
      'https://covers.openlibrary.org/b/olid/OL1M-M.jpg',
    );
    expect(mediumCover('https://books.google.com/books/content?id=x&zoom=1')).toBe(
      'https://books.google.com/books/content?id=x&zoom=1',
    );
  });

  it('draws the cover in the colours of the book', async () => {
    const { host } = await setup({ ...BOOK, cover_c1: '#162b4d', cover_c2: '#e2783a' });
    expect(host.style.getPropertyValue('--c1')).toBe('#162b4d');
    expect(host.style.getPropertyValue('--c2')).toBe('#e2783a');
    expect(host.style.getPropertyValue('--on')).toBe('#fbfaf8');
  });

  it('draws a cover when the image fails to load', async () => {
    const { fixture, host } = await setup();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('.drawn')?.textContent).toContain('Dina');
  });

  it('tries again when the book gets another cover', async () => {
    const { fixture, host } = await setup();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    fixture.componentRef.setInput('book', { ...BOOK, cover_url: 'https://example.test/2.jpg' });
    await fixture.whenStable();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/2.jpg');
  });

  it('does not start the image over when only other data of the book arrives', async () => {
    const { fixture, host } = await setup();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    // the same book again, as the book page gets it from the list and then from the database
    fixture.componentRef.setInput('book', { ...BOOK, cover_c1: '#162b4d', cover_c2: '#e2783a' });
    await fixture.whenStable();
    expect(host.style.getPropertyValue('--c1')).toBe('#162b4d');
    expect(host.querySelector('img')).toBeNull();
  });

  it('fades in an image that was still loading, never one that was already there', async () => {
    const { host } = await setup();
    const img = host.querySelector('img')!;
    // the test DOM never downloads images: complete follows what the test says
    const loading = img.complete === false;
    if (loading) {
      expect(img.classList).toContain('waiting');
      Object.defineProperty(img, 'naturalWidth', { value: 180 });
      img.dispatchEvent(new Event('load'));
      await vi.waitFor(() => expect(img.classList).not.toContain('waiting'));
    } else {
      expect(img.classList).not.toContain('waiting');
    }
  });

  it('shows a cover that is already loaded at once, without fading', async () => {
    const proto = HTMLImageElement.prototype;
    const complete = Object.getOwnPropertyDescriptor(proto, 'complete');
    const width = Object.getOwnPropertyDescriptor(proto, 'naturalWidth');
    Object.defineProperty(proto, 'complete', { configurable: true, get: () => true });
    Object.defineProperty(proto, 'naturalWidth', { configurable: true, get: () => 180 });
    try {
      const { host } = await setup();
      const img = host.querySelector('img')!;
      expect(img.classList).not.toContain('waiting');
    } finally {
      if (complete) Object.defineProperty(proto, 'complete', complete);
      if (width) Object.defineProperty(proto, 'naturalWidth', width);
    }
  });
});
