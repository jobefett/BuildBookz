import type { TradeCard } from '../../core/social/trades';
import { shelfChange, tradesTab } from './trades';

const book = (title: string) => ({ id: title, slug: title, title, authors: [], cover_url: null });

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

describe('shelfChange', () => {
  it('says what leaves and what joins the reader’s own shelf', () => {
    expect(shelfChange(card('owner', 'Hobit'))).toEqual({ gives: 'Dina', gets: 'Hobit' });
    expect(shelfChange(card('requester', 'Hobit'))).toEqual({ gives: 'Hobit', gets: 'Dina' });
    expect(shelfChange(card('owner', null))).toEqual({ gives: 'Dina', gets: null });
    expect(shelfChange(card('requester', null))).toEqual({ gives: null, gets: 'Dina' });
  });
});
