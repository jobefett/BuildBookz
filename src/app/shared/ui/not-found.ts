import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Lost } from './lost';

/** Unknown address; the server answers with status 404. */
@Component({
  selector: 'bb-not-found',
  imports: [RouterLink, Lost],
  template: `
    <bb-lost mark="404">
      <h1 class="bb-title" i18n="@@notFound.title">Stranica nije pronađena</h1>
      <p class="bb-sub" i18n="@@notFound.sub">
        Na ovom mestu nema ničega. Možda je adresa pogrešna ili je stranica premeštena.
      </p>
      <p class="mt-7 flex flex-wrap gap-2.5">
        <a class="bb-btn bb-btn-primary" routerLink="/" i18n="@@notFound.home">Nazad na početnu</a>
        <a class="bb-btn" routerLink="/search" i18n="@@notFound.search">Pretraži knjige</a>
      </p>
    </bb-lost>
  `,
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
