import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { type ColoredBook, bookColors } from './book-colors';
import { BookCover } from './book-cover';
import { hashOf } from './hash';
import { ShelfMoves } from './shelf-moves';

export interface MiniBook extends ColoredBook {
  slug: string;
  title: string;
  authors: string[];
  cover_url: string | null;
  pages?: number | null;
  /**
   * On another reader's shelf: whether the signed-in reader has the book too. Shared books
   * stand first and in full colour, the others step back. Left out where it says nothing.
   */
  shared?: boolean;
}

/**
 * A reader's shelf in miniature: spines in the colours of the covers, without words; the cover
 * comes out above a book under the pointer or focus. The whole shelf is one stop for the Tab
 * key, the arrow keys move along it.
 */
@Component({
  selector: 'bb-mini-shelf',
  imports: [RouterLink, BookCover],
  template: `
    <ul [attr.aria-label]="label()" [class.even]="room()" [style.--room]="room()">
      @for (spine of spines(); track spine.book.id) {
        <li
          [class.up]="moves.up() === spine.book.id"
          [class.dim]="spine.book.shared === false"
          [attr.data-book]="spine.book.id"
        >
          <a
            [routerLink]="['/books', spine.book.slug]"
            [attr.tabindex]="stop() === spine.book.id ? 0 : -1"
            [style.--c1]="spine.colors.c1"
            [style.--c2]="spine.colors.c2"
            [style.width.px]="room() ? null : spine.width"
            [style.height.px]="spine.height"
          >
            <span class="sr-only"
              >{{ spine.book.title }}, {{ spine.book.authors.join(', ')
              }}{{ spine.book.shared ? sharedNote : '' }}</span
            >
            <span class="peek" aria-hidden="true"
              ><bb-book-cover [book]="spine.book" decorative
            /></span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './mini-shelf.css',
  hostDirectives: [ShelfMoves],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MiniShelf {
  protected readonly moves = inject(ShelfMoves);

  readonly books = input.required<readonly MiniBook[]>();
  readonly label = input.required<string>();
  /**
   * For shelves that are compared by their length (genres): the number of books on the longest
   * one. Every book is then equally wide, whatever its number of pages.
   */
  readonly room = input<number | null>(null);

  protected readonly sharedNote = $localize`:@@shelf.shared:, zajednička knjiga`;

  protected readonly spines = computed(() =>
    this.books().map((book) => ({
      book,
      colors: bookColors(book),
      width: Math.round(Math.min(17, Math.max(9, (book.pages || 300) / 34))),
      height: 38 + (hashOf(book.id) % 6) * 3,
    })),
  );

  /** The one book the Tab key stops at: the last one visited, or the first. */
  protected readonly stop = computed(() => {
    const current = this.moves.current();
    const books = this.books();
    return books.some((book) => book.id === current) ? current : books[0]?.id;
  });
}
