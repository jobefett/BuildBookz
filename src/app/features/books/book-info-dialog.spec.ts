import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import { type BookPreview, Books, type LookupHit } from '../../core/books/books';
import type { LookupResult } from '../../core/books/lookup-function';
import { BookInfoDialog } from './book-info-dialog';

const HIT = {
  ...{ id: 'OL2W', work: 'OL2W', title: 'Red Mars', authors: ['Kim Stanley Robinson'] },
  ...{ first_year: 1992, editions: 37, original_title: null, cover_url: null },
} as LookupHit;
const PREVIEW: BookPreview = {
  cover_url: 'https://covers.openlibrary.org/b/id/5-L.jpg',
  genres: ['science_fiction'],
  description: 'Mars, the red planet.',
};

async function setup(answer: LookupResult<BookPreview>) {
  const ref = { close: vi.fn() };
  const books = { preview: vi.fn(async () => answer), import: vi.fn() };
  const cover = { ...HIT, cover_c1: null, cover_c2: null };
  TestBed.configureTestingModule({
    providers: [
      { provide: DialogRef, useValue: ref },
      { provide: DIALOG_DATA, useValue: { hit: HIT, cover } },
      { provide: Books, useValue: books },
    ],
  });
  const fixture = TestBed.createComponent(BookInfoDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = (text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!.click();
  return { el, ref, books, press };
}

describe('BookInfoDialog', () => {
  it('shows what Open Library knows and stores nothing', async () => {
    const { el, ref, books, press } = await setup({ ok: true, value: PREVIEW });
    expect(books.preview).toHaveBeenCalledWith('OL2W');
    const text = el.textContent?.replace(/\s+/g, ' ');
    expect(text).toContain('Prvi put objavljeno 1992.');
    expect(text).toContain('37 izdanja u Open Library.');
    expect(text).toContain('Naučna fantastika');
    // the description is in another language than the page: folded, and named so
    const description = el.querySelector('details')!;
    expect(description.open).toBe(false);
    expect(description.querySelector('summary')?.textContent).toBe('Originalni opis');
    expect(description.textContent).toContain('Mars, the red planet.');
    expect(el.querySelector('img:not(.other)')?.getAttribute('src')).toContain('/5-M.jpg');
    expect(el.querySelector('a')?.href).toBe('https://openlibrary.org/works/OL2W');
    press('Želim');
    expect(ref.close).toHaveBeenCalledWith('wishlist');
    expect(books.import).not.toHaveBeenCalled();
  });

  it('says what the search knew when Open Library does not answer', async () => {
    const { el } = await setup({ ok: false, code: 'unavailable', edition: null });
    expect(el.textContent).toContain('Red Mars');
    expect(el.querySelector('[data-tone=error]')?.textContent).toContain('opis ne vidiš');
  });

  it('says how long to wait when the reader asked too much', async () => {
    const { el } = await setup({ ok: false, code: 'too_many', edition: null, wait: 120 });
    const notices = [...el.querySelectorAll('[data-tone=error]')].map((n) => n.textContent);
    expect(notices).toEqual(['Previše zahteva za kratko vreme. Nastavi za oko 2 min.']);
  });
});
