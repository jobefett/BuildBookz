import {
  ApplicationRef,
  Injectable,
  PLATFORM_ID,
  type Signal,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * True in the browser once the server-rendered page is hydrated and its first data has loaded
 * (the app is stable); always false on the server.
 *
 * Loading placeholders (skeletons) wait for it. During hydration the page's data is still
 * loading in the browser while the server already rendered it: a template branch for "loading"
 * would replace the server's markup, make the page flash and lose clicks made before
 * hydration (they are replayed on the elements the server rendered).
 */
@Injectable({ providedIn: 'root' })
export class AppSettled {
  private readonly state = signal(false);
  readonly settled: Signal<boolean> = this.state.asReadonly();

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      void inject(ApplicationRef)
        .whenStable()
        .then(() => this.state.set(true));
    }
  }
}
