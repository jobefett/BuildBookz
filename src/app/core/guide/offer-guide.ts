import { DestroyRef, Injector, PLATFORM_ID, effect, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

import { guideClosed } from './guide-state';

/** The invitation comes once the page has settled and the visitor had a look at it. */
export const INVITE_AFTER_MS = 1200;

/**
 * Offers the quick guide on this page (a strip at the bottom), once `wanted` says yes, unless
 * the visitor closed it before. `wanted` may answer `undefined` while it does not know yet (a
 * reader's shelf still loading). Browser only; the guide's code loads with the invitation.
 */
export function offerGuide(wanted: () => boolean | undefined = () => true): void {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
  const injector = inject(Injector);
  const destroyed = inject(DestroyRef);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = effect(() => {
    const answer = wanted();
    if (answer === undefined) return;
    watch.destroy();
    if (!answer || guideClosed()) return;
    timer = setTimeout(async () => {
      const { openGuide } = await import('./guide');
      if (!destroyed.destroyed) openGuide(injector, 'home');
    }, INVITE_AFTER_MS);
  });
  destroyed.onDestroy(() => clearTimeout(timer));
}
