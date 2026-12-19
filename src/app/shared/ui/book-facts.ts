import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';

/** "★ 4,5" with words for screen readers; nothing for a book without ratings. */
@Component({
  selector: 'bb-avg-rating',
  imports: [DecimalPipe],
  template: `@if (value() !== null) {
    <i aria-hidden="true">★</i>&ngsp;<span class="sr-only" i18n="@@catalogue.avg"
      >Prosečna ocena</span
    >&ngsp;{{ value() | number: '1.1-1' }}
  }`,
  styles: `
    :host {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    i {
      color: var(--bb-star);
      font-style: normal;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvgRating {
  readonly value = input.required<number | null>();
}

/** "3 vlasnika" */
@Component({
  selector: 'bb-owner-count',
  template: `<ng-container i18n="@@catalogue.owners"
    >{{ value() }} {value(), plural, one {vlasnik} few {vlasnika} other {vlasnika}}</ng-container
  >`,
  styles: `
    :host {
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnerCount {
  readonly value = input.required<number>();
}
