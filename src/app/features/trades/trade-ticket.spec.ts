import { TestBed } from '@angular/core/testing';
import { Dialog } from '@angular/cdk/dialog';
import { provideRouter } from '@angular/router';

import type { TradeCard, TradeCopy } from '../../core/social/trades';
import { TradeTicket } from './trade-ticket';

const copy = (title: string): TradeCopy => ({
  id: title,
  slug: title,
  title,
  authors: [],
  cover_url: null,
  cover_c1: null,
  cover_c2: null,
  pages: null,
  kept: true,
  condition: 'used',
});

function card(more: Partial<TradeCard>): TradeCard {
  return {
    id: 't1',
    status: 'pending',
    direction: 'received',
    role: 'requester',
    initiator: 'owner',
    gift: false,
    answered: false,
    failure: null,
    myDone: false,
    otherDone: false,
    note: null,
    created_at: '2026-12-21',
    book: copy('Dina'),
    offered: null,
    other: { id: 'o', username: 'ana', display_name: 'Ana', city: null, avatar_url: null },
    contact: null,
    ...more,
  };
}

const text = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

async function render(trade: TradeCard) {
  await TestBed.configureTestingModule({
    imports: [TradeTicket],
    providers: [provideRouter([]), { provide: Dialog, useValue: {} }],
  }).compileComponents();
  const fixture = TestBed.createComponent(TradeTicket);
  fixture.componentRef.setInput('card', trade);
  await fixture.whenStable();
  const host = fixture.nativeElement as HTMLElement;
  return {
    host,
    status: () => text(host.querySelector('.status')),
    buttons: () => [...host.querySelectorAll('.actions button')].map(text),
  };
}

describe('TradeTicket', () => {
  it('asks the reader to choose a book for an owner’s offer that left the choice to them', async () => {
    const ticket = await render(card({}));
    expect(text(ticket.host)).toContain('Biraš ti');
    expect(ticket.status()).toBe('Čeka tvoj odgovor');
    expect(ticket.buttons()).toEqual(['Izaberi šta daješ', 'Odbij']);
  });

  it('lets the owner confirm the book chosen in answer, and the other side give up', async () => {
    const answered = { answered: true, offered: copy('Hobit') };
    const owner = await render(card({ ...answered, role: 'owner', direction: 'sent' }));
    expect(owner.status()).toBe('Čeka tvoju potvrdu');
    expect(owner.buttons()).toEqual(['Potvrdi razmenu', 'Odbij']);
    expect(text(owner.host)).toContain('Izabrano u odgovoru');

    TestBed.resetTestingModule();
    const requester = await render(card(answered));
    expect(requester.status()).toBe('Čeka potvrdu druge strane');
    expect(requester.buttons()).toEqual(['Odustani']);
    expect(text(requester.host)).toContain('Tvoj izbor u odgovoru');
  });

  it('gives a book asked for as a gift', async () => {
    const ticket = await render(
      card({ role: 'owner', initiator: 'requester', gift: true, direction: 'received' }),
    );
    expect(text(ticket.host)).toContain('Ana traži tvoju knjigu kao poklon');
    expect(text(ticket.host)).toContain('Ništa, traži je kao poklon');
    expect(ticket.buttons()).toEqual(['Pokloni', 'Odbij']);
  });

  it('offers "done" and the quieter "not done" on an accepted trade', async () => {
    const ticket = await render(card({ status: 'accepted', gift: true }));
    expect(ticket.buttons()).toEqual(['Razmena obavljena', 'Razmena nije obavljena']);
  });

  it('tells a reader who confirmed already what their shelf keeps when the other ends it', async () => {
    const ticket = await render(
      card({
        status: 'failed',
        gift: true,
        myDone: true,
        failure: { byMe: false, reason: 'condition', note: null },
      }),
    );
    expect(ticket.status()).toBe('Nije obavljena');
    expect(text(ticket.host)).toContain(
      'Ana javlja da razmena nije obavljena: „Knjiga nije u opisanom stanju.“',
    );
    expect(text(ticket.host)).toContain('„Dina“ je u biblioteci');
    expect(ticket.buttons()).toEqual([]);
  });

  it('shows the reader’s own words when they chose "Drugo"', async () => {
    const ticket = await render(
      card({
        status: 'failed',
        gift: true,
        failure: { byMe: true, reason: 'other', note: 'Knjiga je ostala kod brata.' },
      }),
    );
    expect(text(ticket.host)).toContain('Tvoj razlog: „Knjiga je ostala kod brata.“');
    expect(text(ticket.host)).toContain('Police se ne menjaju.');
  });
});
