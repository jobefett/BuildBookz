import { TestBed } from '@angular/core/testing';

import { Editions, type IsbnAnswer } from '../../core/books/editions';
import type { LookupResult, NamedEdition } from '../../core/books/lookup-function';
import { type DescribedEdition, EditionForm } from './edition-form';

const ACE: NamedEdition = {
  ...{ id: 'OL2M', book_id: null, title: 'Dune', publisher: 'Ace', year: 1987 },
};
const STORED = { id: 'b9', slug: 'dina-laguna' };

async function setup(answers: { isbn?: IsbnAnswer; describe?: LookupResult<typeof STORED> } = {}) {
  const editions = {
    whoseIsbn: vi.fn(async () => ({
      ok: true,
      value: answers.isbn ?? { match: 'none', edition: null },
    })),
    describe: vi.fn<Editions['describe']>(
      async () => answers.describe ?? { ok: true, value: STORED },
    ),
    correct: vi.fn(),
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
});
