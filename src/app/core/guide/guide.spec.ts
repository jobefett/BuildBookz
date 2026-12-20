import { ApplicationRef, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Auth } from '../auth/auth';
import { type BookCard, Books } from '../books/books';
import { Shelf, type ShelfStatus } from '../books/shelf';
import { Toasts } from '../../shared/ui/toast';
import { openGuide } from './guide';
import { guideClosed, takePick } from './guide-state';

const TITLES = ['Dina', 'Hobit', 'Solaris', 'Fondacija', 'Hiperion', 'Rama', 'Nemezis', 'Dervis'];
const BOOKS = TITLES.map(
  (title, i) =>
    ({
      id: `b${i}`,
      slug: title.toLowerCase(),
      title,
      authors: ['Pisac'],
      cover_url: `https://covers.openlibrary.org/b/id/${i + 1}-L.jpg`,
      cover_c1: null,
      cover_c2: null,
      pages: 300,
      genres: [],
      owner_count: 3,
      avg_rating: null,
    }) as BookCard,
);

async function start(opts: { signedIn?: boolean; owned?: string[] } = {}) {
  const added: [string, ShelfStatus][] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: { signedIn: signal(opts.signedIn ?? false), user: signal(null) } },
      {
        provide: Books,
        useValue: { catalogue: async () => ({ rows: BOOKS, hasMore: false, total: null }) },
      },
      {
        provide: Shelf,
        useValue: {
          statusAmong: async () => new Map((opts.owned ?? []).map((id) => [id, 'owned'])),
          add: async (id: string, status: ShelfStatus) => {
            added.push([id, status]);
            return { status, read: false, available_for_trade: false };
          },
        },
      },
      { provide: Toasts, useValue: { show: vi.fn() } },
    ],
  });
  const app = TestBed.inject(ApplicationRef);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await app.whenStable();
    }
  };
  openGuide(TestBed.inject(Injector), 'home');
  await settle();
  const $ = (selector: string) => document.querySelector<HTMLElement>(`bb-guide ${selector}`);
  const $$ = (selector: string) => [
    ...document.querySelectorAll<HTMLElement>(`bb-guide ${selector}`),
  ];
  const click = async (element: HTMLElement | null | undefined) => {
    element?.click();
    await settle();
  };
  const button = (text: string) =>
    $$('button, a').find((el) => el.textContent?.trim() === text) ?? null;
  return { added, settle, $, $$, click, button };
}

describe('Guide', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('walks a guest from a book at home to the swap, and the book waits for them', async () => {
    const g = await start();
    const covers = g.$$('.choices .cov');
    expect(covers.map((c) => c.getAttribute('aria-label'))).toEqual(
      TITLES.slice(0, 5).map((title) => `Imam „${title}“`),
    );

    await g.click(covers[1]);
    expect(g.$('[role=dialog]')).not.toBeNull();
    expect(g.$('h2')?.textContent).toContain('Hobit je na tvojoj polici.');
    expect(g.$('h2')?.textContent).toContain('I u katalogu svih polica.');
    expect(g.$('.more')?.textContent).toContain('Dodaj knjigu');
    expect(g.$$('.sp.mine')).toHaveLength(1);
    expect(g.added).toEqual([]);

    await g.click(g.button('Ko je traži?'));
    expect(g.$('h2')?.textContent?.trim()).toBe('Ana iz tvog kraja baš traži Hobit.');
    const anas = g.$$('.ana .cov');
    expect(anas.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Biram „Rama“',
      'Biram „Nemezis“',
      'Biram „Dervis“',
    ]);

    await g.click(anas[0]);
    expect(g.$$('.ticket .side').map((side) => side.textContent)).toEqual([
      expect.stringMatching(/^Daješ.*Hobit$/),
      expect.stringMatching(/^Dobijaš.*Rama$/),
    ]);
    expect(g.button('Napravi nalog, Hobit te čeka')).not.toBeNull();

    await g.click(g.button('Razgledaj prvo'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
    expect(takePick()).toEqual({ id: 'b1', title: 'Hobit' });
  });

  it('shows an example when the guest has none of them, and keeps nothing', async () => {
    const g = await start();
    await g.click(g.button('Nijednu, ali pokaži mi'));
    expect(g.$('h2')?.textContent).toContain('Recimo da imaš Dina.');
    expect(takePick()).toBeNull();
  });

  it('puts the book on a signed-in reader’s shelf and does not offer books they keep', async () => {
    const g = await start({ signedIn: true, owned: ['b0', 'b2'] });
    const covers = g.$$('.choices .cov');
    expect(covers.map((c) => c.getAttribute('aria-label'))).toEqual([
      'Imam „Hobit“',
      'Imam „Fondacija“',
      'Imam „Hiperion“',
      'Imam „Rama“',
      'Imam „Nemezis“',
    ]);
    await g.click(covers[0]);
    expect(g.added).toEqual([['b1', 'owned']]);
    await g.click(g.button('Ko je traži?'));
    await g.click(g.$$('.ana .cov')[0]);
    expect(g.button('Dodaj knjigu')).not.toBeNull();
  });

  it('closes for good with ×', async () => {
    const g = await start();
    await g.click(g.$('.invite .x'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
  });
});
