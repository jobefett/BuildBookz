import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  type ActivatedRouteSnapshot,
  type RouterStateSnapshot,
  Router,
  UrlTree,
  provideRouter,
} from '@angular/router';

import { Auth, type Profile } from './auth';
import {
  redirectToOwnProfile,
  requireAuth,
  requireGuest,
  requireMissingUsername,
  requireUsername,
  safeNext,
} from './guards';

function setup(signedIn: boolean, profile: Partial<Profile> | null = null) {
  const fake = {
    signedIn: signal(signedIn),
    loadProfile: () => Promise.resolve(profile as Profile | null),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: Auth, useValue: fake }],
  });
  const router = TestBed.inject(Router);
  const run = <T>(guard: (...args: never[]) => T, url = '/library') =>
    TestBed.runInInjectionContext(() =>
      (guard as (route: ActivatedRouteSnapshot, state: RouterStateSnapshot) => T)(
        {} as ActivatedRouteSnapshot,
        { url } as RouterStateSnapshot,
      ),
    );
  const path = (result: unknown) =>
    result instanceof UrlTree ? router.serializeUrl(result) : result;
  return { run, path };
}

describe('auth guards', () => {
  it('sends guests to sign-in and brings them back afterwards', () => {
    const { run, path } = setup(false);
    expect(path(run(requireAuth, '/library'))).toBe('/login?next=%2Flibrary');
    expect(run(requireGuest)).toBe(true);
  });

  it('lets signed-in readers through and keeps them away from sign-in', () => {
    const { run, path } = setup(true, { username: 'ana' });
    expect(run(requireAuth)).toBe(true);
    expect(path(run(requireGuest))).toBe('/');
  });

  it('asks a reader without a username to choose one', async () => {
    const { run, path } = setup(true, { username: null });
    expect(path(await run(requireUsername))).toBe('/welcome');
    expect(await run(requireMissingUsername)).toBe(true);
  });

  it('does not show the username page to readers who have one', async () => {
    const { run, path } = setup(true, { username: 'ana' });
    expect(await run(requireUsername)).toBe(true);
    expect(path(await run(requireMissingUsername))).toBe('/');
    expect(path(await run(redirectToOwnProfile))).toBe('/u/ana');
  });

  it('keeps ?next= inside the app', () => {
    expect(safeNext('/u/ana')).toBe('/u/ana');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('/\\evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext(undefined)).toBe('/');
  });
});
