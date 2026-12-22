import { TestBed } from '@angular/core/testing';

import { Editions, type IsbnAnswer } from '../../core/books/editions';
import type { SiteEdition } from '../../core/books/editions';
import type { LookupResult, NamedEdition } from '../../core/books/lookup-function';
import { type DescribedEdition, EditionForm } from './edition-form';
import type { CoverChoice } from './edition-rows';

const ACE: NamedEdition = {
  ...{ id: 'OL2M', book_id: null, title: 'Dune', publisher: 'Ace', year: 1987 },
};
const STORED = { id: 'b9', slug: 'dina-laguna' };

const covers: CoverChoice[] = [1, 2, 3].map((n) => ({
  ...{ of: { id: `OL${n}M` }, name: `Ace, 198${n}`, cover_c1: null, cover_c2: null },
  url: `https://covers.openlibrary.org/b/id/${n}-L.jpg`,
}));

async function setup(
  answers: { isbn?: IsbnAnswer; describe?: LookupResult<typeof STORED> } = {},
  more: Record<string, unknown> = {},
) {
  const editions = {
    whoseIsbn: vi.fn(async () => ({
      ok: true,
      value: answers.isbn ?? { match: 'none', edition: null },
    })),
    describe: vi.fn<Editions['describe']>(
      async () => answers.describe ?? { ok: true, value: STORED },
    ),
    correct: vi.fn<Editions['correct']>(async () => ({ ok: true, value: STORED })),
  };
  TestBed.configureTestingModule({ providers: [{ provide: Editions, useValue: editions }] });
  const fixture = TestBed.createComponent(EditionForm);
  const inputs = {
    authors: ['Frank Herbert'],
    genres: ['science_fiction'],
    firstYear: 1965,
    suggested: 'Dina',
    base: { book: 'b1' },
    work: 'OL1W',
    ...more,
  };
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const saved: DescribedEdition[] = [];
  const known: NamedEdition[] = [];
  fixture.componentInstance.saved.subscribe((edition) => saved.push(edition));
  fixture.componentInstance.known.subscribe((edition) => known.push(edition));
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const type = async (name: string, value: string) => {
    const field = el.querySelector<HTMLInputElement>(`[formControlName=${name}]`)!;
    field.value = value;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const submit = async () => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { el, type, submit, editions, saved, known, fixture };
}

describe('EditionForm', () => {
  it('stores what the reader wrote, with the title they searched by', async () => {
    const { el, type, submit, editions, saved } = await setup();
    expect(el.textContent).toContain('naučna fantastika');
    await type('publisher', ' Laguna ');
    await type('year', '2020');
    await submit();
    expect(editions.describe).toHaveBeenCalledWith(
      { book: 'b1' },
      {
        ...{ title: 'Dina', publisher: 'Laguna', year: 2020 },
        ...{ language: 'sr', pages: null, isbn: null },
      },
    );
    expect(saved).toEqual([
      { stored: STORED, name: 'Laguna, 2020', cover: expect.objectContaining({ title: 'Dina' }) },
    ]);
  });

  it('offers an edition that is known by its ISBN', async () => {
    const { el, type, editions, known } = await setup({ isbn: { match: 'same', edition: ACE } });
    await type('isbn', '978-0-441-1727');
    expect(editions.whoseIsbn).not.toHaveBeenCalled();
    await type('isbn', '978-0-441-17271-9');
    expect(editions.whoseIsbn).toHaveBeenCalledWith('9780441172719', { book: 'b1', work: 'OL1W' });
    expect(el.textContent).toContain('Ovo izdanje već postoji: Dune, Ace, 1987.');
    [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('To je moje'))!.click();
    expect(known).toEqual([ACE]);
  });

  it('does not store an edition with another book’s ISBN', async () => {
    const { el, type, submit, editions } = await setup({ isbn: { match: 'other', edition: ACE } });
    await type('isbn', '9780441172719');
    expect(el.textContent).toContain('pripada drugoj knjizi');
    await submit();
    expect(editions.describe).not.toHaveBeenCalled();
  });

  it('says what is wrong before anything is sent', async () => {
    const { el, type, submit, editions } = await setup();
    await type('title', ' ');
    await type('year', '99');
    await submit();
    expect(editions.describe).not.toHaveBeenCalled();
    expect(el.querySelectorAll('.bb-error')).toHaveLength(2);
  });

  it('shows the edition the server found under the same data', async () => {
    const taken = { ok: false, code: 'exists', edition: ACE } as const;
    const { el, submit, saved } = await setup({ describe: taken });
    await submit();
    expect(el.textContent).toContain('Ovo izdanje već postoji');
    expect(saved).toEqual([]);
  });

  describe('the cover of another edition', () => {
    const pick = async (
      el: HTMLElement,
      name: string,
      fixture: { whenStable(): Promise<unknown> },
    ) => {
      const label = [...el.querySelectorAll('.choices label')].find((l) =>
        l.textContent?.includes(name),
      );
      label!.querySelector('input')!.click();
      await fixture.whenStable();
    };

    it('is offered when there are any, and shows at once how it will look', async () => {
      expect((await setup()).el.querySelector('.covers')).toBeNull();
      TestBed.resetTestingModule();
      const { el, submit, editions, fixture } = await setup({}, { covers });
      // without a choice the edition only takes the shade of a cover
      expect(el.querySelector('.preview .veiled')).not.toBeNull();
      await pick(el, 'Ace, 1982', fixture);
      expect(el.querySelector('.preview .cut .other')?.getAttribute('src')).toContain('/2-M.jpg');
      await submit();
      expect(editions.describe.mock.calls[0]?.[1]).toMatchObject({ cover_of: { id: 'OL2M' } });
    });

    it('stays, changes or goes in a correction', async () => {
      const edited = {
        ...{ id: 'b9', slug: 'dina', title: 'Dina', authors: ['Frank Herbert'], genres: [] },
        ...{ cover_url: null, cover_c1: '#102030', cover_c2: '#f0c040', pages: null },
        ...{ publisher: 'Laguna', published_year: 2020, isbn13: null, language: 'sr' },
        ...{ external_id: null, by_reader: true, owner_count: 1 },
        drawn: { cover: covers[0]!.url, cut: true },
      } satisfies SiteEdition;
      const { el, submit, editions, fixture } = await setup({}, { covers, edited });
      // the picture it has now is offered once
      expect(el.querySelectorAll('.choices img')).toHaveLength(3);
      const sent = () => editions.correct.mock.lastCall?.[1].cover_of;
      await submit();
      expect(sent()).toBeUndefined();
      await pick(el, 'Ace, 1983', fixture);
      await submit();
      expect(sent()).toEqual({ id: 'OL3M' });
      await pick(el, 'Bez slike', fixture);
      await submit();
      expect(sent()).toBeNull();
    });
  });
});
