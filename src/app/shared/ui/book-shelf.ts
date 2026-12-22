import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { spineLook } from './book-colors';
import { BookCover } from './book-cover';
import type { BookItem } from './book-list';
import { ShelfMoves } from './shelf-moves';

/**
 * The view "Polica": spines on a shelf, in the colours of their covers and as wide as the books
 * are thick. Hover or focus pulls a book up and its cover comes out above it (see ShelfMoves).
 */
@Component({
  selector: 'bb-book-shelf',
  imports: [RouterLink, BookCover],
  template: `
    <ul [attr.aria-label]="label()">
      @for (spine of spines(); track spine.book.id) {
        <li
          [class.up]="moves.up() === spine.book.id || lit() === spine.book.id"
          [attr.data-book]="spine.book.id"
        >
          <a
            class="spine"
            [routerLink]="['/books', spine.book.slug]"
            [style.--c1]="spine.look.c1"
            [style.--on]="spine.look.on"
            [style.--band]="spine.look.band"
            [style.--w.px]="spine.look.width"
            [style.--h.px]="spine.look.height"
          >
            <span class="sr-only"
              >{{ spine.book.title }}, {{ spine.book.authors.join(', ')
              }}{{ spine.book.edition ? ', ' + spine.book.edition : '' }}</span
            >
            <span class="title" [class.two]="spine.look.width >= 38" aria-hidden="true">{{
              spine.book.title
            }}</span>
            <span class="author" [class.long]="spine.surname.length > 8" aria-hidden="true">{{
              spine.surname
            }}</span>
            <span class="peek" aria-hidden="true"
              ><bb-book-cover [book]="spine.book" decorative
            /></span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './book-shelf.css',
  hostDirectives: [ShelfMoves],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookShelf {
  protected readonly moves = inject(ShelfMoves);

  readonly items = input.required<readonly BookItem[]>();
  readonly label = input.required<string>();
  readonly lit = input<string | null>(null);

  protected readonly spines = computed(() =>
    this.items().map(({ book }) => ({
      book,
      look: spineLook(book),
      surname: (book.authors[0] ?? '').split(' ').at(-1) ?? '',
    })),
  );
}
