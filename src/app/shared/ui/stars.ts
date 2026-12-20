import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  computed,
  inject,
  input,
} from '@angular/core';
import { formatNumber } from '@angular/common';

/**
 * A read-only 1–5 star rating; an average fills the last star partly (3.6 → three and a
 * bit over half). Screen readers hear the number. The editable rating is `bb-rating-input`.
 */
@Component({
  selector: 'bb-stars',
  template: `
    @for (fill of fills(); track $index) {
      <span class="relative inline-block" aria-hidden="true">
        <span class="text-star-empty opacity-55">★</span>
        <span class="absolute inset-y-0 left-0 overflow-hidden" [style.width.%]="fill">★</span>
      </span>
    }
  `,
  host: {
    class: 'inline-flex text-star leading-none',
    role: 'img',
    '[attr.aria-label]': 'label()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Stars {
  private readonly locale = inject(LOCALE_ID);
  readonly value = input.required<number | null>();

  protected readonly fills = computed(() => {
    const value = this.value() ?? 0;
    return [1, 2, 3, 4, 5].map((star) =>
      Math.round(Math.max(0, Math.min(1, value - star + 1)) * 100),
    );
  });

  protected readonly label = computed(() => {
    const value = this.value();
    return value === null
      ? $localize`:@@stars.none:Bez ocene`
      : $localize`:@@stars.label:Ocena ${formatNumber(value, this.locale, '1.0-1')}:rating: od 5`;
  });
}
