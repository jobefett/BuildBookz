import { TestBed } from '@angular/core/testing';

import { Look, readLook } from './look';

describe('readLook', () => {
  it('follows the device and starts with Lampa when nothing is saved', () => {
    const start = { tone: 'lampa', mode: 'auto', view: 'covers', wall: 'moving', motion: null };
    expect(readLook('')).toEqual(start);
    expect(readLook('other=1; sb-token=dark')).toEqual(start);
  });

  it('reads the saved choices among other cookies', () => {
    const cookies =
      'a=b; bb-theme=dark; bb-view=shelf; bb-wall=still; bb-tone=mahovina; bb-motion=off';
    expect(readLook(cookies)).toEqual({
      tone: 'mahovina',
      mode: 'dark',
      view: 'shelf',
      wall: 'still',
      motion: 'off',
    });
  });

  it('ignores values it does not know', () => {
    expect(
      readLook('bb-theme=pink; bb-tone=neon; bb-view=pile; bb-wall=brick; bb-motion=x'),
    ).toEqual({
      tone: 'lampa',
      mode: 'auto',
      view: 'covers',
      wall: 'moving',
      motion: null,
    });
  });
});

describe('Look', () => {
  const html = document.documentElement;

  afterEach(() => {
    for (const name of ['bb-theme', 'bb-tone', 'bb-view', 'bb-wall', 'bb-motion'])
      document.cookie = `${name}=; path=/; max-age=0`;
    delete html.dataset['theme'];
    delete html.dataset['tone'];
    delete html.dataset['motion'];
    vi.restoreAllMocks();
  });

  it('puts the choice on <html> and remembers it', () => {
    const look = TestBed.inject(Look);
    look.setTone('papir');
    look.setMode('dark');
    expect(html.dataset).toMatchObject({ tone: 'papir', theme: 'dark' });
    expect(readLook(document.cookie)).toMatchObject({ tone: 'papir', mode: 'dark' });
  });

  it('remembers the way books are shown', () => {
    const look = TestBed.inject(Look);
    expect(look.view()).toBe('covers');
    look.setView('shelf');
    expect(look.view()).toBe('shelf');
    expect(readLook(document.cookie).view).toBe('shelf');
  });

  it('remembers the wall of covers, except the moving one, which is the default', () => {
    const look = TestBed.inject(Look);
    look.setWall('off');
    expect(look.wall()).toBe('off');
    expect(readLook(document.cookie).wall).toBe('off');
    look.setWall('moving');
    expect(document.cookie).not.toContain('bb-wall');
  });

  it('moves unless the device asks for less motion, and the reader may say otherwise', () => {
    const device = (matches: boolean) =>
      vi.spyOn(window, 'matchMedia').mockImplementation(
        (query) =>
          ({
            matches: matches && query.includes('reduced-motion'),
            addEventListener: () => undefined,
          }) as unknown as MediaQueryList,
      );
    if (!window.matchMedia) Object.assign(window, { matchMedia: () => undefined });
    device(true);
    const look = TestBed.inject(Look);
    expect(look.moves()).toBe(false);
    look.setMotion('on');
    expect(look.moves()).toBe(true);
    expect(html.dataset['motion']).toBe('on');
    expect(readLook(document.cookie).motion).toBe('on');

    device(false);
    look.setMotion('off');
    expect(look.moves()).toBe(false);
    expect(html.dataset['motion']).toBe('off');
  });

  it('forgets light or dark when the reader goes back to the device', () => {
    const look = TestBed.inject(Look);
    look.setMode('dark');
    look.setMode('auto');
    expect(look.mode()).toBe('auto');
    expect(document.cookie).not.toContain('bb-theme');
    expect(html.dataset['theme']).toBe('light');
  });
});
