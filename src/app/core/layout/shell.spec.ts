import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { Auth, type Profile } from '../auth/auth';
import { Shell } from './shell';

async function render(signedIn: boolean, profile: Partial<Profile> | null) {
  const fake = {
    signedIn: signal(signedIn),
    user: signal(signedIn ? { id: profile?.id ?? 'me', email: null } : null),
    profile: signal(profile as Profile | null),
    signOut: () => Promise.resolve(),
  };
  await TestBed.configureTestingModule({
    imports: [Shell],
    providers: [provideRouter([]), { provide: Auth, useValue: fake }],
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
