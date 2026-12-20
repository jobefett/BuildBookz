import { signal } from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';

import { Auth } from '../auth/auth';
import { type BookCard, Books } from '../books/books';
import { type ReaderCard, Readers } from '../readers/readers';
import { SearchPalette } from './search-palette';

const DUNE = { id: 'b1', slug: 'dune', title: 'Dina', authors: ['Frank Herbert'] } as BookCard;
const HOBBIT = { id: 'b2', slug: 'hobbit', title: 'Hobit', authors: [] as string[] } as BookCard;
const DINA = { id: 'r1', username: 'dina', display_name: 'Dina', city: 'Niš' } as ReaderCard;

async function render() {
  vi.useFakeTimers();
  const closed = vi.fn();
  const searched: string[] = [];
  const page = <T>(rows: T[]) => Promise.resolve({ rows, hasMore: false });
  await TestBed.configureTestingModule({
    imports: [SearchPalette],
    providers: [
      provideRouter([]),
      { provide: DialogRef, useValue: { close: closed } },
      { provide: Auth, useValue: { signedIn: signal(false), user: signal(null) } },
      {
        provide: Books,
        useValue: {
          catalogue: () => page([HOBBIT]),
          searchCatalogue: (term: string) => {
            searched.push(term);
            return page(term.startsWith('din') ? [DUNE] : []);
          },
        },
      },
      {
        provide: Readers,
        useValue: { list: ({ query }: { query: string }) => page(query === 'din' ? [DINA] : []) },
      },
    ],
  }).compileComponents();
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const fixture = TestBed.createComponent(SearchPalette);
  const el = fixture.nativeElement as HTMLElement;
  const input = el.querySelector('input')!;
  const settle = async () => {
    await vi.advanceTimersByTimeAsync(400);
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(50);
  };
  await settle();
  return {
    el,
    closed,
    searched,
    navigate,
    settle,
    type: (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    },
    press: (key: string) => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
      fixture.detectChanges();
    },
    groups: () => [...el.querySelectorAll('[role=group] > p')].map((p) => p.textContent?.trim()),
    active: () => el.querySelector('[aria-selected=true] b')?.textContent?.trim(),
  };
}

describe('SearchPalette', () => {
  afterEach(() => vi.useRealTimers());

  it('offers popular books and the pages before anything is typed', async () => {
    const pal = await render();
    expect(pal.groups()).toEqual(['Najviše na policama', 'Stranice']);
    expect(pal.active()).toBe('Hobit');
  });

  it('searches once typing pauses, and the arrows go around', async () => {
    const pal = await render();
    pal.type('di');
    pal.type('din');
    await pal.settle();
    expect(pal.searched).toEqual(['din']);
    expect(pal.groups()).toEqual(['Knjige', 'Čitaoci', 'Pretraga', 'Van sajta']);
    expect(pal.active()).toBe('Dina');
    pal.press('ArrowUp');
    expect(pal.active()).toBe('Potraži „din“ i van našeg sajta');
    pal.press('ArrowUp');
    expect(pal.active()).toBe('Svi rezultati za „din“');
    pal.press('ArrowDown');
    pal.press('ArrowDown');
    pal.press('Enter');
    expect(pal.closed).toHaveBeenCalled();
    expect(pal.navigate).toHaveBeenCalledWith(['/books', 'dune'], { queryParams: undefined });
  });

  it('opens the search page when Enter comes before the results', async () => {
    const pal = await render();
    pal.type('dina');
    pal.press('Enter');
    expect(pal.navigate).toHaveBeenCalledWith(['/search'], { queryParams: { q: 'dina' } });
  });

  it('says when nothing was found and still leads to the search page', async () => {
    const pal = await render();
    pal.type('xyz');
    await pal.settle();
    expect(pal.groups()).toEqual(['Pretraga', 'Van sajta']);
    expect(pal.el.querySelector('[role=status]')?.textContent).toContain('„xyz“');
  });

  it('looks for the text outside the site on the Add a book page', async () => {
    const pal = await render();
    pal.type('xyz');
    await pal.settle();
    pal.press('ArrowDown');
    expect(pal.active()).toBe('Potraži „xyz“ i van našeg sajta');
    pal.press('Enter');
    expect(pal.navigate).toHaveBeenCalledWith(['/books/add'], { queryParams: { q: 'xyz' } });
  });
});
