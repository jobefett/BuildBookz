import type { TradeCard, TradeCopy } from '../../core/social/trades';
import { sidesOf } from './trade-ticket';
import { tradesTab } from './trades';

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
