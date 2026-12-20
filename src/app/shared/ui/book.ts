import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { bookColors, thickness } from './book-colors';
import { BookCover, type CoverBook } from './book-cover';

/**
 * A book as an object: spine, pages and cover in 3D, as thick as its number of pages. It lifts
 * and turns while an element around it with the class `bb-turns` is hovered or holds keyboard
 * focus (see styles.css). Decorative: the title stands next to it.
 */
@Component({
  selector: 'bb-book',
  imports: [BookCover],
  template: `
    <span class="body">
      <span class="back"></span>
      <span class="spine"></span>
      <span class="pages"></span>
      <span class="face"
        ><bb-book-cover [book]="book()" [large]="large()" [soon]="soon()" decorative
      /></span>
    </span>
  `,
  styleUrl: './book.css',
  host: {
    'aria-hidden': 'true',
    '[style.--c1]': 'colors().c1',
    '[style.--c2]': 'colors().c2',
    '[style.--k]': 'thickness()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookObject {
  readonly book = input.required<CoverBook & { pages?: number | null }>();
  /** The big book of a page: a large image, loaded at once. */
  readonly large = input(false, { transform: booleanAttribute });
  /** Among the first books of a page: the image is loaded at once. */
  readonly soon = input(false, { transform: booleanAttribute });

  protected readonly colors = computed(() => bookColors(this.book()));
  protected readonly thickness = computed(() => thickness(this.book().pages).toFixed(3));
}
