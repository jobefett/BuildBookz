import { ApplicationRef, Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Auth } from '../auth/auth';
import { type BookCard, Books } from '../books/books';
import { NavHistory } from '../layout/nav-history';
import { Badges } from '../social/badges';
import { Toasts } from '../../shared/ui/toast';
import { type GuideStart, openGuide } from './guide';
import { guideClosed } from './guide-state';

const TITLES = ['Dina', 'Hobit', 'Solaris', 'Fondacija', 'Hiperion', 'Rama', 'Nemezis'];
const BOOKS = TITLES.map(
  (title, i) =>
    ({
      id: `b${i}`,
      slug: title.toLowerCase(),
      title,
      authors: ['Pisac'],
      // the last book has no picture, so it goes to the end
      cover_url: i === 0 ? null : `https://covers.openlibrary.org/b/id/${i + 1}-L.jpg`,
      cover_c1: null,
      cover_c2: null,
      pages: 300,
      genres: [],
      owner_count: 3,
      avg_rating: null,
    }) as BookCard,
);

async function start(opts: { signedIn?: boolean; from?: GuideStart; books?: BookCard[] } = {}) {
  const show = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: { signedIn: signal(opts.signedIn ?? false), user: signal(null) } },
      {
        provide: Books,
        useValue: {
          catalogue: async () => ({ rows: opts.books ?? BOOKS, hasMore: false, total: null }),
        },
      },
      { provide: Badges, useValue: {} },
      { provide: NavHistory, useValue: { section: signal(null) } },
      { provide: Toasts, useValue: { show } },
    ],
  });
  const app = TestBed.inject(ApplicationRef);
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      await app.whenStable();
    }
  };
  openGuide(TestBed.inject(Injector), opts.from ?? 'home');
  await settle();
  const $ = (selector: string) => document.querySelector<HTMLElement>(`bb-guide ${selector}`);
  const $$ = (selector: string) => [
    ...document.querySelectorAll<HTMLElement>(`bb-guide ${selector}`),
  ];
  const text = (selector: string) => $(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const click = async (element: HTMLElement | null | undefined) => {
    element?.click();
    await settle();
  };
  const button = (name: string | RegExp) =>
    $$('button, a').find((el) => {
      const label = el.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      return typeof name === 'string' ? label === name : name.test(label);
    }) ?? null;
  return { show, settle, $, $$, text, click, button };
}

describe('Guide', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => document.querySelector('.cdk-overlay-container')?.replaceChildren());

  it('invites on the home page with a labelled strip that stops nothing', async () => {
    const g = await start();
    expect(g.$('[role=dialog]')).toBeNull();
    expect(g.text('.invite .label')).toBe('Brzi vodič');
    expect(g.text('.invite h2')).toBe('Prvi put ovde? Ovako radi BuildBookz.');
    // covers with a picture first
    expect(g.$$('.invite bb-book-cover')).toHaveLength(5);
    expect(g.button('Pokreni brzi vodič')).not.toBeNull();
    expect(g.button('Ne, hvala')).not.toBeNull();
  });

  it('walks a guest through six steps along the menu and ends with the note', async () => {
    const g = await start();
    await g.click(g.button('Pokreni brzi vodič'));
    expect(g.$('[role=dialog]')).not.toBeNull();
    expect(g.text('.top .label')).toBe('Brzi vodič');
    expect(g.text('.top .count')).toBe('Korak 1 od 6');
    expect(g.$$('.steps button span').map((b) => b.textContent)).toEqual([
      'Šta je BuildBookz',
      'Dodaj svoje knjige',
      'Nudiš i želiš',
      'Nađi knjige i ljude',
      'Dogovori razmenu',
      'Gde je šta',
    ]);
    expect(g.$('.steps [aria-current=step]')?.textContent).toContain('Šta je BuildBookz');
    expect(g.text('h2')).toBe('BuildBookz je polica za tvoje papirne knjige, na internetu.');
    expect(g.text('.scene')).toContain('Sve možeš da razgledaš i bez naloga.');
    expect(document.activeElement?.id).toBe('bb-guide-h');

    await g.click(g.button(/^Dalje: Dodaj svoje knjige/));
    expect(g.text('.top .count')).toBe('Korak 2 od 6');
    // a step already seen is ticked off
    expect(g.$$('.steps button.done')).toHaveLength(1);
    expect(g.text('h2')).toBe('Dodaj knjige koje imaš kod kuće.');
    expect(g.$$('.where').map((w) => w.textContent?.replace(/\s+/g, ''))).toEqual([
      'Moje›Mojabiblioteka',
      'Istraži›Knjige',
    ]);
    expect(document.activeElement?.id).toBe('bb-guide-h');

    await g.click(g.button(/^Dalje: Nudiš i želiš/));
    expect(g.text('h2')).toBe('Reci šta nudiš, a šta želiš.');
    await g.click(g.button(/^Dalje: Nađi knjige i ljude/));
    expect(g.$$('.where').map((w) => w.textContent?.replace(/\s+/g, ''))).toEqual([
      'Društvo›Sverazmene',
      'Istraži›Čitaoci',
      'Društvo›Sličanukus',
    ]);
    await g.click(g.button(/^Dalje: Dogovori razmenu/));
    expect(g.$$('.where').map((w) => w.textContent?.replace(/\s+/g, ''))).toEqual([
      'Moje›Mojerazmene',
      'Društvo›Poruke',
    ]);
    await g.click(g.button(/Nazad$/));
    expect(g.text('h2')).toBe('Nađi knjige i ljude.');
    // a step of the list opens at once
    await g.click(g.$$('.steps button')[5]);

    expect(g.text('h2')).toBe('Gde je šta.');
    // the whole menu, also what a guest does not see yet
    expect(g.$$('.map h3').map((h) => h.textContent)).toEqual(['Istraži', 'Moje', 'Društvo']);
    expect(g.$$('.map li b').map((b) => b.textContent)).toEqual([
      'Knjige',
      'Čitaoci',
      'Statistika',
      'Moja biblioteka',
      'Moj profil',
      'Moje razmene',
      'Prijatelji',
      'Sličan ukus',
      'Sve razmene',
      'Poruke',
    ]);
    expect(g.text('.later')).toContain('Bez naloga vidiš Istraži i Sve razmene');
    expect(g.text('.note')).toContain('Ovo je bio samo brzi pregled.');
    expect(g.text('.note')).not.toContain('Detaljno uputstvo');
    expect(g.button(/^Dalje/)).toBeNull();
    expect(g.button('Preskoči')).toBeNull();
    expect(g.button('Napravi nalog')?.getAttribute('href')).toBe('/register');

    await g.click(g.button('Razgledaj prvo'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
    // the guide that was walked through says itself where it waits: no tip on top
    expect(g.show).not.toHaveBeenCalled();
    expect(Object.keys(localStorage)).toEqual(['bb-guide']);
  });

  it('opens straight at the first step from the settings or the footer', async () => {
    const g = await start({ from: 'menu', signedIn: true });
    expect(g.$('.invite')).toBeNull();
    expect(g.text('h2')).toBe('BuildBookz je polica za tvoje papirne knjige, na internetu.');
    expect(g.text('.scene')).not.toContain('bez naloga');

    await g.click(g.$$('.steps button')[5]);
    expect(g.$('.later')).toBeNull();
    expect(g.button('Dodaj knjigu')?.getAttribute('href')).toBe('/books/add');
    expect(g.button('Napravi nalog')).toBeNull();
    await g.click(g.button('Zatvori'));
    expect(document.querySelector('bb-guide')).toBeNull();
  });

  it('skips from any step and is not offered again', async () => {
    const g = await start();
    await g.click(g.button('Pokreni brzi vodič'));
    await g.click(g.button('Preskoči'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
  });

  it('closes the invitation for good and says where the guide waits', async () => {
    const g = await start();
    await g.click(g.button('Ne, hvala'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
    // without a gear on screen (as in this test) the same words come as a toast
    expect(g.show).toHaveBeenCalledWith(
      'Brzi vodič te čeka u meniju, pod „Izgled“, i u podnožju strane.',
      6000,
    );
  });

  it('closes the invitation with ×', async () => {
    const g = await start();
    await g.click(g.$('.invite .x'));
    expect(document.querySelector('bb-guide')).toBeNull();
    expect(guideClosed()).toBe(true);
  });

  it('shows nothing when the catalogue is empty', async () => {
    const g = await start({ books: [] });
    expect(document.querySelector('bb-guide')).toBeNull();
    // not closed for good: a later visit may have books to show
    expect(guideClosed()).toBe(false);
    expect(g.show).not.toHaveBeenCalled();
  });
});
