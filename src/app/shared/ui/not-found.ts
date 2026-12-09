import { ChangeDetectionStrategy, Component, RESPONSE_INIT, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Unknown address; the server answers with status 404. */
@Component({
  selector: 'bb-not-found',
  imports: [RouterLink],
  template: `
    <h1 class="bb-title" i18n="@@notFound.title">Stranica nije pronađena</h1>
    <p class="bb-sub">
      <a class="bb-link" routerLink="/" i18n="@@notFound.home">Nazad na početnu</a>
    </p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFound {
  constructor() {
    const response = inject(RESPONSE_INIT, { optional: true });
    if (response) response.status = 404;
  }
}
