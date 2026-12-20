import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { type ColoredBook, bookColors } from '../../shared/ui/book-colors';

/** Spines in the longest row; a row of more copies draws one spine for several of them. */
const MOST = 24;

/** How many copies one spine stands for, so that the longest row still fits. */
export function copiesPerSpine(most: number): number {
  return Math.max(1, Math.ceil(most / MOST));
}

/**
 * A number drawn with books: one spine, in the colours of the book's cover, for every reader who
 * owns it; an outline for every reader who wants it (there is no copy yet). Decorative: the
 * number is written next to it. All of it is one background, however many spines there are.
 */
@Component({
  selector: 'app-copies',
  template: '',
  styles: `
    :host {
      --step: 13px;
      /* a little ink, so that a dark cover is seen on a dark page and a white one on a light one */
      --body: color-mix(in oklab, var(--c1), var(--bb-ink) 18%);
      display: block;
      width: calc(var(--n) * var(--step));
      max-width: 100%;
      height: 30px;
      background:
        linear-gradient(
            90deg,
            rgb(0 0 0 / 0.3),
            transparent 22%,
            rgb(255 255 255 / 0.16) 45%,
            transparent 70%,
            rgb(0 0 0 / 0.24)
          )
          0 0 / var(--step) 100%,
        linear-gradient(var(--c2), var(--c2)) 0 5px / 100% 2px no-repeat,
        linear-gradient(var(--c2), var(--c2)) 0 calc(100% - 5px) / 100% 1px no-repeat,
        linear-gradient(var(--body), var(--body));
      mask: linear-gradient(90deg, #000 11px, transparent 0) 0 0 / var(--step) 100%;
    }
    :host(.wish) {
      --line: linear-gradient(var(--bb-muted), var(--bb-muted));
      background:
        var(--line) 0 0 / 100% 1.5px no-repeat,
        linear-gradient(
            90deg,
            var(--bb-muted) 1.5px,
            transparent 0 9.5px,
            var(--bb-muted) 0 11px,
            transparent 0
          )
          0 0 / var(--step) 100%;
    }
  `,
  host: {
    'aria-hidden': 'true',
    '[class.wish]': 'wish()',
    '[style.--c1]': 'colors().c1',
    '[style.--c2]': 'colors().c2',
    '[style.--n]': 'spines()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Copies {
  readonly book = input.required<ColoredBook>();
  readonly count = input.required<number>();
  /** Copies one spine stands for, the same in every row (see copiesPerSpine). */
  readonly unit = input(1);
  readonly wish = input(false, { transform: booleanAttribute });

  protected readonly colors = computed(() => bookColors(this.book()));
  protected readonly spines = computed(() => Math.max(1, Math.round(this.count() / this.unit())));
}
