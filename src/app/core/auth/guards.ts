import { inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';

import { Auth } from './auth';

/** Only signed-in readers; guests go to sign-in and come back afterwards. */
export const requireAuth: CanActivateFn = (_route, state) => {
  if (inject(Auth).signedIn()) return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { next: state.url } });
};

/** Sign-in and registration are for guests; a signed-in reader goes home. */
export const requireGuest: CanActivateFn = () =>
  inject(Auth).signedIn() ? inject(Router).createUrlTree(['/']) : true;

/** A signed-in reader without a username chooses one before using the app. */
export const requireUsername: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!auth.signedIn()) return true;
  const profile = await auth.loadProfile();
  return profile && !profile.username ? router.createUrlTree(['/welcome']) : true;
};

/** The username page only makes sense while the reader has none. */
export const requireMissingUsername: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!auth.signedIn()) return router.createUrlTree(['/login']);
  const profile = await auth.loadProfile();
  return profile?.username ? router.createUrlTree(['/']) : true;
};

/** "My profile": a signed-in reader goes to their public profile. */
export const redirectToOwnProfile: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  if (!auth.signedIn()) return true;
  const profile = await auth.loadProfile();
  return profile?.username ? router.createUrlTree(['/u', profile.username]) : true;
};

/** Keeps `?next=` inside the app (router paths only, never another site). */
export function safeNext(value: string | null | undefined): string {
  return value && /^\/(?![/\\])/.test(value) ? value : '/';
}
