import { TestBed } from '@angular/core/testing';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { of } from 'rxjs';

import { Shelf } from '../../core/books/shelf';
import { Trades } from '../../core/social/trades';
import { ConditionDialog, type ConditionDialogData } from './condition-dialog';
import { ConditionTag } from './condition-tag';
import { TradeDialog, type TradeDialogData } from './trade-dialog';

const book = { id: 'b1', title: 'Dina', authors: ['Frank Herbert'], cover_url: null };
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

/** Renders a dialog's content on its own, with a shelf and trades that record their calls. */
async function openContent(
  component: typeof ConditionDialog | typeof TradeDialog,
  data: ConditionDialogData | TradeDialogData,
) {
  const update = vi.fn(async (_id: string, change: object) => change);
  const offer = vi.fn(async () => true);
  const close = vi.fn();
  await TestBed.configureTestingModule({
    imports: [component],
    providers: [
      { provide: DIALOG_DATA, useValue: data },
      { provide: DialogRef, useValue: { close } },
      { provide: Shelf, useValue: { update } },
      { provide: Trades, useValue: { offer, myTradeBooks: async () => [] } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent<ConditionDialog | TradeDialog>(component);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host,
    update,
    offer,
    close,
    choose: (condition: string) =>
      host.querySelector<HTMLInputElement>(`#condition-${condition}`)!.click(),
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

    dialog.choose('used');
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

    dialog.choose('like_new');
    await dialog.submit();
    await vi.waitFor(() => expect(dialog.offer).toHaveBeenCalledWith('r1', 'b1', ''));
    expect(dialog.update).toHaveBeenCalledWith('b1', { condition: 'like_new' });
  });

  it('does not ask again for a condition that is known', async () => {
    const dialog = await openContent(TradeDialog, { ...data, condition: 'used' });
    expect(dialog.host.querySelector('fieldset')).toBeNull();
    await dialog.submit();
    await vi.waitFor(() => expect(dialog.offer).toHaveBeenCalledOnce());
    expect(dialog.update).not.toHaveBeenCalled();
  });
});
