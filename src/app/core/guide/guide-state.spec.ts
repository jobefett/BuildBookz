import { closeGuide, guideClosed } from './guide-state';

describe('guide state', () => {
  beforeEach(() => localStorage.clear());

  it('remembers that the guide was closed', () => {
    expect(guideClosed()).toBe(false);
    closeGuide();
    expect(guideClosed()).toBe(true);
  });
});
