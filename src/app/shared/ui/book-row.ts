import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { BookCover, type CoverBook } from './book-cover';

export interface RowBook extends CoverBook {
  slug: string;
}

/**
 * One book on a paper strip (drawn in CSS, see book-row.css): the cover sticks out above the strip,
 * on hover the strip glides right and the cover turns like a book on a shelf.
 * Extra content (rating, label) is projected to the right.
 */
@Component({
  selector: 'bb-book-row',
  imports: [RouterLink, BookCover],
  template: `
    <a
      class="row"
      [routerLink]="['/books', book().slug]"
      [style.animation-delay.ms]="(index() % 20) * 40"
    >
      <bb-book-cover class="cover" [book]="book()" decorative />
      <span class="min-w-0 flex-1 py-3">
        <b class="block truncate text-base leading-tight font-semibold">{{ book().title }}</b>
        <small class="block truncate text-[13px] text-muted">{{
          sub() ?? book().authors.join(', ')
        }}</small>
      </span>
      <ng-content />
    </a>
  `,
  styleUrl: './book-row.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookRow {
  readonly book = input.required<RowBook>();
  readonly sub = input<string | null>(null);
  readonly index = input(0);
}
