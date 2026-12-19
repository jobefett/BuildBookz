import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  TemplateRef,
  contentChild,
  inject,
  input,
} from '@angular/core';

import type { BookFacts, ListBook } from '../../core/books/books';
import type { ShelfLookup } from '../../core/books/shelf-lookup';
import { Look } from '../../core/theme/look';
import { RoomLight } from '../../core/theme/room-light';
import { bookColors } from './book-colors';
import { BookGallery } from './book-gallery';
import { BookRows } from './book-rows';
import { BookShelf } from './book-shelf';

/** One entry of a list of books; pages add what they know (a rating, when it was added). */
export interface BookItem {
  /** With counts from the catalogue a list shows rating, owners and genres by itself. */
  book: ListBook & Partial<BookFacts>;
}

/* Angular reads only the signatures of the template guards. */
/* eslint-disable @typescript-eslint/no-unused-vars */

export interface BookItemContext<T> {
  $implicit: T;
}

/**
 * A line about each book instead of its rating and owners: under the cover, and in the list
 * after the author, unless the page fills the right side of the line too. `<ng-template [bbBookNote]="items()" let-item>…</ng-template>`
 */
@Directive({ selector: 'ng-template[bbBookNote]' })
export class BookNote<T extends BookItem> {
  /** Only gives `let-item` its type. */
  readonly bbBookNote = input.required<readonly T[]>();
  readonly template = inject<TemplateRef<BookItemContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T extends BookItem>(
    _directive: BookNote<T>,
    context: unknown,
  ): context is BookItemContext<T> {
    return true;
  }
}

/** The right side of a line in the list view, instead of genres, rating and owners. */
@Directive({ selector: 'ng-template[bbBookSide]' })
export class BookSide<T extends BookItem> {
  readonly bbBookSide = input.required<readonly T[]>();
  readonly template = inject<TemplateRef<BookItemContext<T>>>(TemplateRef);

  static ngTemplateContextGuard<T extends BookItem>(
    _directive: BookSide<T>,
    context: unknown,
  ): context is BookItemContext<T> {
    return true;
  }
}

/* eslint-enable @typescript-eslint/no-unused-vars */

/** Books the way the reader wants to see them: covers, a list, or spines on a shelf. */
@Component({
  selector: 'bb-book-list',
  imports: [BookGallery, BookRows, BookShelf],
  template: `
    @switch (look.view()) {
      @case ('shelf') {
        <bb-book-shelf [items]="items()" [label]="label()" [lit]="lit()" />
      }
      @case ('list') {
        <bb-book-rows
          [items]="items()"
          [label]="label()"
          [lit]="lit()"
          [shelf]="shelf()"
          [note]="note()?.template ?? null"
          [side]="side()?.template ?? null"
        />
      }
      @default {
        <bb-book-gallery
          [items]="items()"
          [label]="label()"
          [lit]="lit()"
          [shelf]="shelf()"
          [note]="note()?.template ?? null"
        />
      }
    }
  `,
  host: {
    class: 'bb-busy block',
    '[attr.aria-busy]': 'busy()',
    '(pointerover)': 'light($event.target)',
    '(pointerleave)': 'room.rest()',
    '(focusin)': 'light($event.target)',
    '(focusout)': 'room.rest()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookList<T extends BookItem> {
  protected readonly look = inject(Look);
  protected readonly room = inject(RoomLight);

  readonly items = input.required<readonly T[]>();
  /** The list's name for screen readers. */
  readonly label = input.required<string>();
  /** Rows of the previous parameters stay on screen, faded, while new ones load. */
  readonly busy = input(false);
  /** The signed-in reader's status of each book, for the round shelf buttons; null: no buttons. */
  readonly shelf = input<ShelfLookup | null>(null);
  /** The id of a book lifted by the page itself ("Iznenadi me"). */
  readonly lit = input<string | null>(null);

  protected readonly note = contentChild<BookNote<T>>(BookNote);
  protected readonly side = contentChild<BookSide<T>>(BookSide);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.room.rest());
  }

  /** The room takes the accent colour of the book under the pointer or focus. */
  protected light(target: EventTarget | null): void {
    const id = (target as Element).closest<HTMLElement>('[data-book]')?.dataset['book'];
    const item = id && this.items().find(({ book }) => book.id === id);
    if (item) this.room.shine(bookColors(item.book).c2);
    else this.room.rest();
  }
}
