import {
  bookColors,
  buttonColors,
  contrast,
  legibleColors,
  shadeOver,
  spineLook,
  thickness,
} from './book-colors';

describe('book colours', () => {
  it('uses the colours of the cover, with ink that reads on them', () => {
    expect(bookColors({ id: 'a', cover_c1: '#162b4d', cover_c2: '#e2783a' })).toEqual({
      c1: '#162b4d',
      c2: '#e2783a',
      on: '#fbfaf8',
    });
    expect(bookColors({ id: 'a', cover_c1: '#ece9e2', cover_c2: '#3a3a3a' }).on).toBe('#1b1a18');
  });

  it('always picks the same pair for a book without colours', () => {
    const first = bookColors({ id: 'book-1', cover_c1: null, cover_c2: null });
    expect(first.c1).toMatch(/^#[0-9a-f]{6}$/);
    expect(bookColors({ id: 'book-1' })).toEqual(first);
  });

  it('darkens a spine until its title reads well', () => {
    for (const c1 of ['#e07a3c', '#94918b', '#886f49', '#2e85b2', '#d8490e', '#808080']) {
      const spine = spineLook({ id: c1, cover_c1: c1, cover_c2: '#ffffff' });
      expect(contrast(spine.c1, spine.on)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('colours a button like the book only where it stands out and reads well', () => {
    const { light, dark } = buttonColors({ id: 'a', cover_c1: '#162b4d', cover_c2: '#e2b83a' });
    // the yellow accent shows on a dark page; on a light one the dark blue board does
    expect(dark).toEqual({ fill: '#e2b83a', ink: '#1b1a18' });
    expect(light).toEqual({ fill: '#162b4d', ink: '#fbfaf8' });
    const grey = buttonColors({ id: 'a', cover_c1: '#f1f0ee', cover_c2: '#e8e6e2' });
    expect(grey.light).toBeNull();
    for (const c of [light, dark]) expect(contrast(c!.fill, c!.ink)).toBeGreaterThanOrEqual(4.5);
  });

  it('draws the bands in ink when the accent would not show on the spine', () => {
    const close = spineLook({ id: 'a', cover_c1: '#22261a', cover_c2: '#2a2e22' });
    expect(close.band).toBe(close.on);
    const clear = spineLook({ id: 'a', cover_c1: '#22261a', cover_c2: '#d8a15e' });
    expect(clear.band).toBe('#d8a15e');
  });

  it('makes thick books thick, within limits', () => {
    expect(thickness(96)).toBe(0.08);
    expect(thickness(null)).toBe(0.1);
    expect(thickness(1200)).toBe(0.19);
    expect(spineLook({ id: 'a', pages: 90 }).width).toBe(28);
    expect(spineLook({ id: 'a', pages: 900 }).width).toBe(52);
  });

  it('shades a light picture more than a dark one', () => {
    const shade = (c1: string, c2: string) =>
      shadeOver(bookColors({ id: 'a', cover_c1: c1, cover_c2: c2 }));
    expect(shade('#14151e', '#203040')).toBe(0.35);
    expect(shade('#ffffff', '#f0e9d0')).toBeGreaterThan(0.55);
  });

  it('darkens a board no words would read on', () => {
    const colors = bookColors({ id: 'a', cover_c1: '#8f7a6a', cover_c2: '#ffffff' });
    expect(legibleColors(colors)).toMatchObject({ c2: '#ffffff', on: '#fbfaf8' });
    expect(legibleColors(colors).c1).not.toBe('#8f7a6a');
  });
});
