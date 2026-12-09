import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Placeholder for pages that arrive in later phases (the navigation already shows them). */
@Component({
  selector: 'bb-coming-soon',
  template: `
    <h1 class="bb-title">{{ title() }}</h1>
    <p class="bb-sub" i18n="@@comingSoon.sub">Ova stranica stiže uskoro.</p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComingSoon {
  /** Bound from the route data. */
  readonly title = input('');
}
