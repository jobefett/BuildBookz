import { TestBed } from '@angular/core/testing';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { of } from 'rxjs';

import { Shelf } from '../../core/books/shelf';
import { type OwnBook, Trades } from '../../core/social/trades';
import { Toasts } from './toast';
import { ConditionDialog, type ConditionDialogData } from './condition-dialog';
import { ConditionTag } from './condition-tag';
import { TradeDialog, type TradeDialogData } from './trade-dialog';

const book = { id: 'b1', title: 'Dina', authors: ['Frank Herbert'], cover_url: null };

function own(id: string, title: string, more: Partial<OwnBook> = {}): OwnBook {
  return {
    id,
    slug: id,
    title,
    authors: ['Pisac'],
    cover_url: null,
    cover_c1: null,
    cover_c2: null,
    pages: null,
    forTrade: false,
    condition: 'used',
    ...more,
  };
}
const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim();

describe('ConditionTag', () => {
  async function render(inputs: Record<string, unknown>) {
    const open = vi.fn(() => ({ closed: of({ condition: 'damaged' }) }));
    await TestBed.configureTestingModule({
      imports: [ConditionTag],
      providers: [{ provide: Dialog, useValue: { open } }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ConditionTag);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.whenStable();
    return { fixture, open, host: fixture.nativeElement as HTMLElement };
  }

  it('says what another reader’s copy is like, or that they have not said', async () => {
    const { fixture, host } = await render({ value: 'used' });
    expect(text(host)).toBe('Stanje: Čitana');
    fixture.componentRef.setInput('value', null);
    await fixture.whenStable();
    expect(text(host)).toBe('Stanje nije navedeno');
    expect(host.querySelector('button')).toBeNull();
  });

  it('is a button on the reader’s own copy and tells when it changed', async () => {
    const { fixture, open, host } = await render({ value: null, mine: book });
    const button = host.querySelector('button')!;
    expect(text(button)).toBe('Navedi stanje');
    expect(button.getAttribute('aria-label')).toBe('Navedi stanje: Dina');
    const changed = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    button.click();
    expect(open).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledWith({ condition: 'damaged' });
  });
});

/**
 * Renders a dialog's content on its own, with a shelf and trades that record their calls; the
 * reader owns `mine` and the other reader offers `theirs` for trade.
 */
async function openContent(
  component: typeof ConditionDialog | typeof TradeDialog,
  data: ConditionDialogData | TradeDialogData,
  { mine = [], theirs = [] }: { mine?: OwnBook[]; theirs?: OwnBook[] } = {},
) {
  const update = vi.fn(async (_id: string, change: object) => change);
  const offer = vi.fn(async () => true);
  const request = vi.fn(async () => true);
  const answer = vi.fn(async () => true);
  const close = vi.fn();
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
      { provide: Shelf, useValue: { update } },
      { provide: Toasts, useValue: { show: () => undefined } },
      {
        provide: Trades,
        useValue: {
          offer,
          request,
          answer,
          myBooks: async () => mine,
          tradeBooksOf: async () => theirs,
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent<ConditionDialog | TradeDialog>(component);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  const click = async (selector: string) => {
    host.querySelector<HTMLInputElement>(selector)!.click();
    await fixture.whenStable();
  };
  return {
    host,
    update,
    offer,
    request,
    answer,
    close,
    choose: (condition: string) => click(`#condition-${condition}`),
    pick: (id: string) => click(`#book-${id}`),
    back: (value: string) => click(`#return-${value}`),
    alert: () => text(host.querySelector('[role=alert]')),
    submit: async () => {
      host.querySelector<HTMLButtonElement>('button[type=submit]')!.click();
      await fixture.whenStable();
    },
    button: (name: string) => [...host.querySelectorAll('button')].find((b) => text(b) === name),
  };
}

describe('ConditionDialog', () => {
  it('does not offer a copy until its condition is chosen', async () => {
    const dialog = await openContent(ConditionDialog, { book, condition: null, offered: false });
    await dialog.submit();
    expect(dialog.update).not.toHaveBeenCalled();
    expect(text(dialog.host.querySelector('[role=alert]'))).toContain('Izaberi stanje');

    await dialog.choose('used');
    await dialog.submit();
    expect(dialog.update).toHaveBeenCalledWith('b1', {
      condition: 'used',
      available_for_trade: true,
    });
    expect(dialog.close).toHaveBeenCalledOnce();
  });

  it('takes an offer back and leaves the condition with the copy', async () => {
    const dialog = await openContent(ConditionDialog, { book, condition: 'used', offered: true });
    dialog.button('Povuci iz razmene')!.click();
    await vi.waitFor(() => expect(dialog.close).toHaveBeenCalledOnce());
    expect(dialog.update).toHaveBeenCalledWith('b1', { available_for_trade: false });
  });
});

describe('TradeDialog, offering a copy', () => {
  const data: TradeDialogData = { mode: 'offer', book, reader: { id: 'r1', name: 'Ana' } };

  it('asks for the condition when it is not known, and stores it before the offer', async () => {
    const dialog = await openContent(TradeDialog, { ...data, condition: null });
    await dialog.submit();
    expect(dialog.offer).not.toHaveBeenCalled();

    await dialog.choose('like_new');
    await dialog.submit();
    await vi.waitFor(() =>
      expect(dialog.offer).toHaveBeenCalledWith('r1', 'b1', {
        gift: false,
        offeredBookId: null,
        note: '',
      }),
    );
    expect(dialog.update).toHaveBeenCalledWith('b1', { condition: 'like_new' });
  });

  it('does not ask again for a condition that is known', async () => {
    const dialog = await openContent(TradeDialog, { ...data, condition: 'used' });
    expect(dialog.host.querySelector('#condition-used')).toBeNull();
    await dialog.submit();
    await vi.waitFor(() => expect(dialog.offer).toHaveBeenCalledOnce());
    expect(dialog.update).not.toHaveBeenCalled();
  });

  it('leaves the book in return to a reader who offers none, or gives the copy away', async () => {
    const dialog = await openContent(TradeDialog, { ...data, condition: 'used' });
    expect(text(dialog.host.querySelector('bb-choice-cards'))).toContain('Knjigu zauzvrat');
    expect(dialog.host.querySelector('#book-x')).toBeNull();
    await dialog.back('gift');
    await dialog.submit();
    await vi.waitFor(() =>
      expect(dialog.offer).toHaveBeenCalledWith('r1', 'b1', {
        gift: true,
        offeredBookId: null,
        note: '',
      }),
    );
  });

  it('asks for one of the trade books the other reader offers', async () => {
    const dialog = await openContent(
      TradeDialog,
      { ...data, condition: 'used' },
      { theirs: [own('x', 'Hobit', { forTrade: true })] },
    );
    await dialog.submit();
    expect(dialog.offer).not.toHaveBeenCalled();
    expect(dialog.alert()).toContain('Izaberi knjigu koju tražiš zauzvrat');

    await dialog.pick('x');
    await dialog.submit();
    await vi.waitFor(() =>
      expect(dialog.offer).toHaveBeenCalledWith('r1', 'b1', {
        gift: false,
        offeredBookId: 'x',
        note: '',
      }),
    );
  });
});

describe('TradeDialog, asking for a book', () => {
  const data: TradeDialogData = { mode: 'ask', book, reader: { id: 'o1', name: 'Ana' } };
  const mine = [
    own('t', 'Hobit', { forTrade: true }),
    own('u', 'Ana Karenjina', { condition: null }),
  ];

  it('wants a book in return or a gift before it sends anything', async () => {
    const dialog = await openContent(TradeDialog, data, { mine });
    await dialog.submit();
    expect(dialog.request).not.toHaveBeenCalled();
    expect(dialog.alert()).toContain('Molim kao poklon');

    await dialog.back('gift');
    expect(dialog.host.querySelector('#book-t')).toBeNull();
    await dialog.submit();
    await vi.waitFor(() =>
      expect(dialog.request).toHaveBeenCalledWith({
        ownerId: 'o1',
        bookId: 'b1',
        offeredBookId: null,
        gift: true,
        note: '',
      }),
    );
  });

  it('lists the books marked for trade first, then every other book the reader owns', async () => {
    const dialog = await openContent(TradeDialog, data, { mine });
    await dialog.back('book');
    const groups = [...dialog.host.querySelectorAll('bb-book-pick [role=group]')];
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Za razmenu',
      'Ostale tvoje knjige',
    ]);
  });

  it('stores the condition of a chosen book that has none, then the request', async () => {
    const dialog = await openContent(TradeDialog, data, { mine });
    await dialog.back('book');
    await dialog.pick('u');
    await dialog.submit();
    expect(dialog.request).not.toHaveBeenCalled();
    expect(dialog.alert()).toContain('Izaberi stanje');

    await dialog.choose('damaged');
    await dialog.submit();
    await vi.waitFor(() => expect(dialog.request).toHaveBeenCalledOnce());
    expect(dialog.update).toHaveBeenCalledWith('u', { condition: 'damaged' });
    expect(dialog.request).toHaveBeenCalledWith({
      ownerId: 'o1',
      bookId: 'b1',
      offeredBookId: 'u',
      gift: false,
      note: '',
    });
  });
});

describe('TradeDialog, answering an offer', () => {
  const data: TradeDialogData = {
    mode: 'answer',
    book,
    reader: { id: 'o1', name: 'Ana' },
    trade: 't1',
  };

  it('sends the chosen book as the answer, without a note', async () => {
    const dialog = await openContent(TradeDialog, data, { mine: [own('t', 'Hobit')] });
    expect(dialog.host.querySelector('#return-gift')).toBeNull();
    expect(dialog.host.querySelector('textarea')).toBeNull();
    await dialog.submit();
    expect(dialog.answer).not.toHaveBeenCalled();

    await dialog.pick('t');
    await dialog.submit();
    await vi.waitFor(() => expect(dialog.answer).toHaveBeenCalledWith('t1', 't'));
    expect(dialog.close).toHaveBeenCalledWith(true);
  });
});

describe('BookPick', () => {
  it('finds books by title or author without accents once the list is long', async () => {
    const books = [
      'Zločin i kazna',
      'Hobit',
      'Dina',
      'Ana Karenjina',
      'Rat i mir',
      'Proces',
      'Stranac',
    ];
    const dialog = await openContent(
      TradeDialog,
      { mode: 'answer', book, reader: { id: 'o1', name: 'Ana' }, trade: 't1' },
      { mine: books.map((title, index) => own(`k${index}`, title)) },
    );
    const search = dialog.host.querySelector<HTMLInputElement>('bb-book-pick input[type=search]')!;
    search.value = 'zlocin';
    search.dispatchEvent(new Event('input'));
    await vi.waitFor(() =>
      expect(dialog.host.querySelectorAll('bb-book-pick input[type=radio]')).toHaveLength(1),
    );
    expect(dialog.host.querySelector('#book-k0')).not.toBeNull();
  });
});
