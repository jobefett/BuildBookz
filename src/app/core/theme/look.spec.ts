import { TestBed } from '@angular/core/testing';

import { Look, readLook } from './look';

describe('readLook', () => {
  it('follows the device and starts with Lampa when nothing is saved', () => {
    const start = { tone: 'lampa', mode: 'auto', view: 'covers' };
    expect(readLook('')).toEqual(start);
    expect(readLook('other=1; sb-token=dark')).toEqual(start);
  });

  it('reads the saved choices among other cookies', () => {
    expect(readLook('a=b; bb-theme=dark; bb-view=shelf; bb-tone=mahovina')).toEqual({
      tone: 'mahovina',
      mode: 'dark',
      view: 'shelf',
    });
  });

  it('ignores values it does not know', () => {
    expect(readLook('bb-theme=pink; bb-tone=neon; bb-view=pile')).toEqual({
      tone: 'lampa',
      mode: 'auto',
      view: 'covers',
    });
  });
});

describe('Look', () => {
  const html = document.documentElement;

  afterEach(() => {
    for (const name of ['bb-theme', 'bb-tone', 'bb-view'])
      document.cookie = `${name}=; path=/; max-age=0`;
    delete html.dataset['theme'];
    delete html.dataset['tone'];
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

  it('forgets light or dark when the reader goes back to the device', () => {
    const look = TestBed.inject(Look);
    look.setMode('dark');
    look.setMode('auto');
    expect(look.mode()).toBe('auto');
    expect(document.cookie).not.toContain('bb-theme');
    expect(html.dataset['theme']).toBe('light');
  });
});
