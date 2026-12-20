import { ChangeDetectionStrategy, Component, inject } from '@angular/core';

import { Auth } from '../../core/auth/auth';
import { GuestHome } from './guest-home';
import { ReaderHome } from './reader-home';

/** Home: an invitation for guests, the latest from their own shelf and friends for readers. */
@Component({
  selector: 'app-home',
  imports: [GuestHome, ReaderHome],
  template: `
    @if (auth.signedIn()) {
      <app-reader-home />
    } @else {
      <app-guest-home />
    }
  `,
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly auth = inject(Auth);
}
