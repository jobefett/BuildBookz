import { ChangeDetectionStrategy, Component } from '@angular/core';

/**
 * Lucide's "globe", drawn here instead of through `@lucide/angular`: every Lucide icon the app
 * uses lands in the first load (see CLAUDE.md), and this one is only needed by "look beyond the
 * site" (search, Add a book, the guide), all of them loaded later.
 */
@Component({
  selector: 'bb-globe-icon',
  template: `
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </svg>
  `,
  styles: `
    :host {
      display: block;
      width: 20px;
      height: 20px;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlobeIcon {}
