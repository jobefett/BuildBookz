import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import type { BookCard } from '../../core/books/books';
import { Look } from '../../core/theme/look';
import { BookList, BookNote } from './book-list';

const book = (id: string, over: Partial<BookCard> = {}): BookCard => ({
  id,
  slug: id,
  title: `Knjiga ${id}`,
  authors: ['Isaac Asimov'],
  cover_url: null,
  cover_c1: null,
  cover_c2: null,
  pages: 300,
  genres: ['science_fiction'],
  owner_count: 2,
  avg_rating: 4.5,
  ...over,
});

@Component({
  imports: [BookList, BookNote],
  template: `
    <bb-book-list [items]="items()" label="Knjige">
      @if (notes()) {
        <ng-template [bbBookNote]="items()" let-item>beleška {{ item.book.id }}</ng-template>
      }
    </bb-book-list>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  readonly items = signal([{ book: book('a') }, { book: book('b', { avg_rating: null }) }]);
  readonly notes = signal(false);
}

describe('BookList', () => {
  async function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(Page);
    await fixture.whenStable();
    return { fixture, host: fixture.nativeElement as HTMLElement, look: TestBed.inject(Look) };
  }

  afterEach(() => {
    document.cookie = 'bb-view=; path=/; max-age=0';
  });

  it('shows covers, a list or a shelf, each with the same named list of links', async () => {
    const { fixture, host, look } = await setup();
    for (const [view, selector] of [
      ['covers', 'bb-book-gallery'],
      ['list', 'bb-book-rows'],
      ['shelf', 'bb-book-shelf'],
    ] as const) {
      look.setView(view);
      await fixture.whenStable();
      expect(host.querySelectorAll(`${selector} li`)).toHaveLength(2);
      expect(host.querySelector('ul')?.getAttribute('aria-label')).toBe('Knjige');
      const link = host.querySelector('a:not([aria-hidden])');
      expect(link?.getAttribute('href')).toBe('/books/a');
      expect(link?.textContent).toContain('Knjiga a');
    }
  });

  it('shows rating and owners, or the line of the page instead', async () => {
    const { fixture, host } = await setup();
    expect(host.querySelector('li')?.textContent).toMatch(/4[.,]5/);
    expect(host.querySelectorAll('bb-owner-count')).toHaveLength(2);
    fixture.componentInstance.notes.set(true);
    await fixture.whenStable();
    expect(host.querySelector('li')?.textContent).toContain('beleška a');
    expect(host.querySelector('bb-owner-count')).toBeNull();
  });

  it('moves along the shelf with the arrow keys, Home and End', async () => {
    const { fixture, host, look } = await setup();
    fixture.componentInstance.items.set(['a', 'b', 'c'].map((id) => ({ book: book(id) })));
    look.setView('shelf');
    await fixture.whenStable();
    const links = [...host.querySelectorAll<HTMLElement>('a')];
    const press = (key: string) =>
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
    document.body.append(host);
    links[0].focus();
    press('ArrowRight');
    expect(document.activeElement).toBe(links[1]);
    press('End');
    expect(document.activeElement).toBe(links[2]);
    press('ArrowRight');
    expect(document.activeElement).toBe(links[2]);
    press('Home');
    expect(document.activeElement).toBe(links[0]);
    host.remove();
  });
});
