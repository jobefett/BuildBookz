import { TestBed } from '@angular/core/testing';

import { Look, readLook } from './look';

describe('readLook', () => {
  it('follows the device and starts with Lampa when nothing is saved', () => {
    expect(readLook('')).toEqual({ tone: 'lampa', mode: 'auto' });
    expect(readLook('other=1; sb-token=dark')).toEqual({ tone: 'lampa', mode: 'auto' });
  });

  it('reads the saved palette and theme among other cookies', () => {
    expect(readLook('a=b; bb-theme=dark; bb-tone=mahovina')).toEqual({
      tone: 'mahovina',
      mode: 'dark',
    });
  });

  it('ignores values it does not know', () => {
    expect(readLook('bb-theme=pink; bb-tone=neon')).toEqual({ tone: 'lampa', mode: 'auto' });
  });
});

describe('Look', () => {
  const html = document.documentElement;

  afterEach(() => {
    for (const name of ['bb-theme', 'bb-tone']) document.cookie = `${name}=; path=/; max-age=0`;
    delete html.dataset['theme'];
    delete html.dataset['tone'];
  });

  it('puts the choice on <html> and remembers it', () => {
    const look = TestBed.inject(Look);
    look.setTone('papir');
    look.setMode('dark');
    expect(html.dataset).toMatchObject({ tone: 'papir', theme: 'dark' });
    expect(readLook(document.cookie)).toEqual({ tone: 'papir', mode: 'dark' });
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
