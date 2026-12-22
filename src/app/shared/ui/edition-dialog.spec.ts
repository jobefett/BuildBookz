import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import { Books, type LookupHit } from '../../core/books/books';
import { Editions, type PrintedEdition, type Story } from '../../core/books/editions';
import { type MyCopy, Shelf } from '../../core/books/shelf';
import { EditionDialog, type EditionDialogData } from './edition-dialog';
import { Toasts } from './toast';

const BOOK = {
  id: 'b1',
  title: 'Dina',
  authors: ['Frank Herbert'],
  cover_url: null,
  cover_c1: null,
  cover_c2: null,
};
const STORY: Story = {
  id: 's1',
  title: 'Dina',
  authors: ['Frank Herbert'],
  genres: ['science_fiction'],
  first_year: 1965,
  work: 'OL1W',
  editions: [
    {
      ...BOOK,
      slug: 'dina',
      pages: 640,
      genres: [],
      publisher: 'Laguna',
      published_year: 2020,
      isbn13: null,
      language: 'sr',
      external_id: null,
      by_reader: true,
      owner_count: 2,
    },
  ],
};
const printed = (id: string, publisher: string, language: string): PrintedEdition => ({
  ...{ id, publisher, language, title: 'Dune', year: 1987 },
  ...{ pages: 535, isbn13: null, cover_url: null },
});
const PRINTED = [printed('OL2M', 'Ace', 'en'), printed('OL3M', 'Heyne', 'de')];
const HIT = { id: 'OL2M', work: 'OL1W', title: 'Dune', known_as: 'Dina' } as LookupHit;

const copy = (chosen: boolean): MyCopy => ({
  ...{ status: 'owned', available_for_trade: false, condition: null, edition_chosen: chosen },
  edition: { id: 'b1', slug: 'dina', title: 'Dina', publisher: 'Laguna', published_year: 2020 },
});

async function setup(
  data: Partial<EditionDialogData>,
  mine: MyCopy[] = [],
  answers: { put?: null; change?: 'owned' } = {},
) {
  const ref = { close: vi.fn(), disableClose: false };
  const shelf = {
    copies: async () => mine,
    put: vi.fn(async () => ('put' in answers ? null : 'owned')),
    changeEdition: vi.fn(async () => answers.change ?? 'changed'),
  };
  const books = {
    import: vi.fn(async (id: string) => ({ ok: true, value: { id: `book-${id}`, slug: 'dune' } })),
  };
  const editions = {
    storyOf: async () => STORY,
    printed: async () => ({ ok: true, value: PRINTED }),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: DialogRef, useValue: ref },
      { provide: DIALOG_DATA, useValue: { mode: 'own', book: BOOK, bookId: 'b1', ...data } },
      { provide: Books, useValue: books },
      { provide: Editions, useValue: editions },
      { provide: Shelf, useValue: shelf },
      { provide: Toasts, useValue: { show: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(EditionDialog);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const row = (text: string) =>
    [...el.querySelectorAll('li')].find((li) => li.textContent?.includes(text));
  const press = async (button: Element | null | undefined) => {
    (button as HTMLButtonElement).click();
    await fixture.whenStable();
  };
  const button = (text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
  return { el, ref, shelf, books, row, button, press, fixture };
}

describe('EditionDialog', () => {
  it('lists the editions on the site, then those of Open Library, by language too', async () => {
    const { el, row, button, press } = await setup({});
    expect([...el.querySelectorAll('h3')].map((h) => h.textContent?.trim())).toEqual([
      'Već na sajtu',
      'Ostala izdanja iz Open Library',
    ]);
    expect(row('Laguna, 2020')?.textContent).toContain('uneo čitalac');
    await press(button('nemački'));
    expect(el.querySelectorAll('li')).toHaveLength(1);
    expect(row('Heyne, 1987')).toBeDefined();
  });

  it('stores the chosen edition and puts it on the shelf', async () => {
    const { ref, shelf, books, row, press } = await setup({});
    await press(row('Ace, 1987')?.querySelector('button'));
    expect(books.import).toHaveBeenCalledWith('OL2M');
    expect(shelf.put).toHaveBeenCalledWith('book-OL2M', 'owned', true);
    expect(ref.close).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'book-OL2M', slug: 'dune', title: 'Dune' }),
    );
  });

  it('puts the book on the shelf without an answer when the edition is left for later', async () => {
    const { ref, shelf, books, button, press } = await setup({});
    await press(button('Izaberi izdanje kasnije'));
    expect(books.import).not.toHaveBeenCalled();
    expect(shelf.put).toHaveBeenCalledWith('b1', 'owned');
    expect(ref.close).toHaveBeenCalledWith(expect.objectContaining({ id: 'b1', slug: 'dina' }));
  });

  it('stores a book found outside first when its edition is left for later', async () => {
    const { shelf, books, button, press } = await setup({ bookId: null, hit: HIT });
    await press(button('Izaberi izdanje kasnije'));
    expect(books.import).toHaveBeenCalledWith('OL2M');
    expect(shelf.put).toHaveBeenCalledWith('book-OL2M', 'owned');
  });

  it('names the copy the reader left for later instead of adding another one', async () => {
    const { shelf, row, press } = await setup({ mode: 'look' }, [copy(false)]);
    await press(row('Ace, 1987')?.querySelector('button'));
    expect(shelf.changeEdition).toHaveBeenCalledWith('b1', 'book-OL2M');
    expect(shelf.put).not.toHaveBeenCalled();
  });

  it('marks the edition the reader has, and says when the wanted one is there already', async () => {
    const { el, ref, row, press } = await setup({ mode: 'change' }, [copy(true)], {
      change: 'owned',
    });
    expect(row('Laguna, 2020')?.textContent).toContain('Imaš ga');
    expect(row('Laguna, 2020')?.querySelector('button')).toBeNull();
    await press(row('Ace, 1987')?.querySelector('button'));
    expect(el.querySelector('[role=alert]')?.textContent).toContain('već imaš na polici');
    expect(ref.close).not.toHaveBeenCalled();
  });

  it('stays open with a message when the shelf could not be changed', async () => {
    const { el, ref, button, press } = await setup({}, [], { put: null });
    await press(button('Izaberi izdanje kasnije'));
    expect(el.querySelector('[role=alert]')?.textContent).toContain('Nije uspelo');
    expect(ref.close).not.toHaveBeenCalled();
    expect(ref.disableClose).toBe(false);
  });

  it('starts with the form for a title no edition carries', async () => {
    const { el } = await setup({ mode: 'look', bookId: null, hit: HIT, describe: true });
    expect(el.querySelector('h2')?.textContent).toContain('Dodaj svoje izdanje');
    const title = el.querySelector<HTMLInputElement>('[formControlName=title]');
    expect(title?.value).toBe('Dina');
  });
});
