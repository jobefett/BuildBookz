import { closeGuide, forgetPick, guideClosed, rememberPick, takePick } from './guide-state';

describe('guide state', () => {
  beforeEach(() => localStorage.clear());

  it('remembers that the guide was closed', () => {
    expect(guideClosed()).toBe(false);
    closeGuide();
    expect(guideClosed()).toBe(true);
  });

  it('gives the chosen book back once', () => {
    rememberPick({ id: 'b1', title: 'Dina' });
    expect(takePick()).toEqual({ id: 'b1', title: 'Dina' });
    expect(takePick()).toBeNull();
  });

  it('forgets a choice after 30 days, and one taken back', () => {
    rememberPick({ id: 'b1', title: 'Dina' });
    expect(takePick(Date.now() + 31 * 86_400_000)).toBeNull();
    rememberPick({ id: 'b1', title: 'Dina' });
    forgetPick();
    expect(takePick()).toBeNull();
  });

  it('ignores what it cannot read', () => {
    localStorage.setItem('bb-guide-book', '{not json');
    expect(takePick()).toBeNull();
    localStorage.setItem('bb-guide-book', JSON.stringify({ id: 7, at: Date.now() }));
    expect(takePick()).toBeNull();
  });
});
