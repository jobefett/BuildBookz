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

describe('Shell account button', () => {
  it('shows the first name of the signed-in reader', async () => {
    const el = await render(true, {
      id: '00000000-0000-4000-8000-000000000002',
      display_name: 'Ana Petrović',
      username: 'ana',
      avatar_url: null,
    });
    expect(el.querySelector('.me-button')?.textContent).toContain('Ana');
  });

  // a reader whose profile row is missing (production lost two) still sees a usable button
  it('is never empty when the profile is missing', async () => {
    const el = await render(true, null);
    expect(el.querySelector('.me-button')?.textContent?.trim()).toBe('Moj nalog');
    expect(el.querySelector('.login-link')).toBeNull();
  });

  it('shows the sign-in link to guests', async () => {
    const el = await render(false, null);
    expect(el.querySelector('.me-button')).toBeNull();
    expect(el.querySelector('.login-link')).not.toBeNull();
  });
});

describe('Shell menu groups', () => {
  const ANA = {
    id: '00000000-0000-4000-8000-000000000002',
    display_name: 'Ana Petrović',
    username: 'ana',
    avatar_url: null,
  };
  const groups = (el: HTMLElement) =>
    [...el.querySelectorAll('nav summary')].map((s) => s.textContent?.trim().split(/\s/)[0]);
  const links = (el: HTMLElement) =>
    [...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim().split(/\s/)[0]);

  it('shows a guest only the public pages and a note about the rest', async () => {
    const el = await render(false, null);
    expect(groups(el)).toEqual(['Istraži', 'Društvo']);
    expect(links(el)).toEqual(['Početna', 'Knjige', 'Čitaoci', 'Statistika', 'Razmene', 'Prijavi']);
    expect(el.querySelector('.guest-note')?.textContent).toContain('Posle prijave');
  });

  it('shows a signed-in reader three groups and no note', async () => {
    const el = await render(true, ANA);
    expect(groups(el)).toEqual(['Istraži', 'Moje', 'Društvo']);
    expect(el.querySelectorAll('nav details a')).toHaveLength(9);
    expect(el.querySelector('.guest-note')).toBeNull();
  });

  it('adds the counts up on a closed group', async () => {
    const el = await render(true, ANA, [1, 2, 0]);
    const social = [...el.querySelectorAll('nav details')].at(-1)!;
    expect(social.hasAttribute('open')).toBe(false);
    expect(social.querySelector('summary .count')?.textContent).toBe('3');
    expect(social.querySelector('summary .sr-only')?.textContent).toMatch(/\(3 /);
  });
});
