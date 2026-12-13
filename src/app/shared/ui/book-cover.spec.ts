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
    expect(host.querySelector('svg')).not.toBeNull();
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

  it('draws a cover when the image fails to load', async () => {
    const { fixture, host } = await setup();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    expect(host.querySelector('img')).toBeNull();
    expect(host.querySelector('svg')).not.toBeNull();
  });

  it('tries again when the book gets another cover', async () => {
    const { fixture, host } = await setup();
    host.querySelector('img')!.dispatchEvent(new Event('error'));
    await fixture.whenStable();
    fixture.componentRef.setInput('book', { ...BOOK, cover_url: 'https://example.test/2.jpg' });
    await fixture.whenStable();
    expect(host.querySelector('img')?.getAttribute('src')).toBe('https://example.test/2.jpg');
  });
});
