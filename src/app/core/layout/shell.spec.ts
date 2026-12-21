import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Auth, type Profile } from '../auth/auth';
import { Badges } from '../social/badges';
import { Shell } from './shell';

async function render(
  signedIn: boolean,
  profile: Partial<Profile> | null,
  counts: [number, number, number] = [0, 0, 0],
) {
  const fake = {
    signedIn: signal(signedIn),
    user: signal(signedIn ? { id: profile?.id ?? 'me', email: null } : null),
    profile: signal(profile as Profile | null),
    signOut: () => Promise.resolve(),
  };
  await TestBed.configureTestingModule({
    imports: [Shell],
    providers: [
      provideRouter([]),
      { provide: Auth, useValue: fake },
      {
        provide: Badges,
        useValue: {
          friendRequests: signal(counts[0]),
          tradeRequests: signal(counts[1]),
          unreadMessages: signal(counts[2]),
          refresh: () => undefined,
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(Shell);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

const ANA = {
  id: '00000000-0000-4000-8000-000000000002',
  display_name: 'Ana Petrović',
  username: 'ana',
  avatar_url: null,
};

describe('Shell account button', () => {
  const account = (el: HTMLElement) => el.querySelector('button.me');

  it('names the signed-in reader', async () => {
    const el = await render(true, ANA);
    expect(account(el)?.getAttribute('aria-label')).toBe('Moj nalog, Ana Petrović');
  });

  // a reader whose profile row is missing (production lost two) still sees a usable button
  it('is never empty when the profile is missing', async () => {
    const el = await render(true, null);
    expect(account(el)?.getAttribute('aria-label')).toBe('Moj nalog');
    expect(account(el)?.querySelector('svg')).not.toBeNull();
    expect(el.querySelector('.sign-in')).toBeNull();
  });

  it('shows the sign-in link to guests', async () => {
    const el = await render(false, null);
    expect(account(el)).toBeNull();
    expect(el.querySelector('.sign-in')).not.toBeNull();
  });
});

describe('Shell menu', () => {
  const first = (node: Element) => node.textContent?.trim().split(/\s/)[0];
  const menu = (el: HTMLElement) => el.querySelector('bb-top-bar nav')!;
  const groups = (el: HTMLElement) => [...menu(el).querySelectorAll('button')].map(first);
  const links = (el: HTMLElement) => [...menu(el).querySelectorAll('a')].map(first);

  it('shows a guest only the public pages and a note about the rest', async () => {
    const el = await render(false, null);
    expect(groups(el)).toEqual(['Istraži', 'Društvo']);
    // "Sve razmene" is the one page of "Društvo" a guest can open
    expect(links(el)).toEqual(['Početna', 'Knjige', 'Čitaoci', 'Statistika', 'Sve', 'Prijavi']);
    expect(el.querySelector('.guest-note')?.textContent).toContain('Posle prijave');
  });

  it('shows a signed-in reader three groups and no note', async () => {
    const el = await render(true, ANA);
    expect(groups(el)).toEqual(['Istraži', 'Moje', 'Društvo']);
    const panels = [...menu(el).querySelectorAll('[bbDropdownPanel]')];
    expect(panels.map((panel) => [...panel.querySelectorAll('a')].map(first))).toEqual([
      ['Knjige', 'Čitaoci', 'Statistika'],
      ['Moja', 'Moj', 'Moje'],
      ['Prijatelji', 'Sličan', 'Sve', 'Poruke'],
    ]);
    expect(el.querySelector('.guest-note')).toBeNull();
  });

  it('adds the counts up on a closed group and on "Meni"', async () => {
    const el = await render(true, ANA, [1, 2, 0]);
    const [, mine, social] = [...menu(el).querySelectorAll('button')];
    expect(social!.getAttribute('aria-expanded')).toBe('false');
    expect(social!.querySelector('.dot')).not.toBeNull();
    // friend requests are in "Društvo", the trades on "Moje razmene" in "Moje"
    expect(social!.querySelector('.sr-only')?.textContent).toMatch(/\(1 /);
    expect(mine!.querySelector('.sr-only')?.textContent).toMatch(/\(2 /);
    const more = [...el.querySelectorAll('bb-dock button')].at(-1)!;
    expect(more.querySelector('.sr-only')?.textContent).toMatch(/\(3 /);
  });

  it('puts the library in the bottom bar, for guests the trades', async () => {
    const dock = (el: HTMLElement) => [...el.querySelectorAll('bb-dock a')].map(first);
    expect(dock(await render(true, ANA))).toEqual(['Početna', 'Knjige', 'Biblioteka']);
    TestBed.resetTestingModule();
    expect(dock(await render(false, null))).toEqual(['Početna', 'Knjige', 'Razmene']);
  });
});
