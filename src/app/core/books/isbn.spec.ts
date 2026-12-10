import { toIsbn13 } from './isbn';

describe('toIsbn13', () => {
  it('keeps a valid ISBN-13 and converts an ISBN-10', () => {
    expect(toIsbn13('978-0-441-17271-9')).toBe('9780441172719');
    expect(toIsbn13('0 441 17271 7')).toBe('9780441172719');
    expect(toIsbn13('080442957x')).toBe('9780804429573');
  });

  it('rejects text and wrong check digits', () => {
    expect(toIsbn13('9780441172710')).toBeNull();
    expect(toIsbn13('dune')).toBeNull();
  });
});
