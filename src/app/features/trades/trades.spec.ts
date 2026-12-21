import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { Books } from '../../core/books/books';
import { Shelf } from '../../core/books/shelf';
import { Badges } from '../../core/social/badges';
import { type TradeCard, type TradeCopy, Trades as TradesService } from '../../core/social/trades';
import { sidesOf } from './trade-ticket';
import { Trades, tradesTab } from './trades';

const book = (title: string): TradeCopy => ({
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

function card(role: TradeCard['role'], offered: string | null): TradeCard {
  return {
    id: 't1',
    status: 'accepted',
    direction: 'sent',
    role,
    initiator: 'requester',
    myDone: false,
    otherDone: false,
    note: null,
    created_at: '2026-12-17',
    book: book('Dina'),
    offered: offered ? book(offered) : null,
    other: { id: 'o', username: 'ana', display_name: 'Ana', city: null, avatar_url: null },
    contact: null,
  };
}

describe('tradesTab', () => {
  it('starts guests on the offers and signed-in readers on their received requests', () => {
    expect(tradesTab(undefined, false)).toBe('offers');
    expect(tradesTab(undefined, true)).toBe('received');
    expect(tradesTab('wanted', false)).toBe('wanted');
    expect(tradesTab('sent', true)).toBe('sent');
    expect(tradesTab('nonsense', true)).toBe('received');
  });
});

describe('sidesOf', () => {
  it('tells what the signed-in reader gets and what they give', () => {
    const titles = (role: TradeCard['role'], offered: string | null) => {
      const { gets, gives } = sidesOf(card(role, offered));
      return [gets?.title ?? null, gives?.title ?? null];
    };
    expect(titles('owner', 'Hobit')).toEqual(['Hobit', 'Dina']);
    expect(titles('requester', 'Hobit')).toEqual(['Dina', 'Hobit']);
    expect(titles('owner', null)).toEqual([null, 'Dina']);
    expect(titles('requester', null)).toEqual(['Dina', null]);
  });
});

describe('Trades', () => {
  it('counts the offers and wishes again when another tab opens', async () => {
    let offered = 3;
    const empty = { rows: [], hasMore: false, total: 0 };
    TestBed.configureTestingModule({
      providers: [
        { provide: Auth, useValue: { user: signal(null), signedIn: signal(false) } },
        {
          provide: Books,
          useValue: {
            listedCounts: async () => ({
              offers: { total: offered, genres: [] },
              wanted: { total: 2, genres: [] },
            }),
            listed: async () => empty,
            offeredCovers: async () => [],
          },
        },
        { provide: TradesService, useValue: {} },
        { provide: Shelf, useValue: {} },
        { provide: Badges, useValue: { tradeRequests: signal(0) } },
        { provide: Dialog, useValue: {} },
      ],
    });
    TestBed.overrideComponent(Trades, { set: { template: '', imports: [] } });
    const fixture = TestBed.createComponent(Trades);
    const counts = () =>
      (
        fixture.componentInstance as unknown as { counts: () => { offers: { total: number } } }
      ).counts()?.offers.total;
    await fixture.whenStable();
    expect(counts()).toBe(3);

    // somebody offers a book while the reader looks at another tab
    offered = 4;
    fixture.componentRef.setInput('tab', 'wanted');
    await fixture.whenStable();
    expect(counts()).toBe(4);
  });
});
