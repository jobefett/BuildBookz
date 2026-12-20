import { DestroyRef, Directive, inject, input } from '@angular/core';

import { RoomLight } from '../../core/theme/room-light';
import { type ColoredBook, bookColors } from './book-colors';

/**
 * The room takes the accent colour of the book under the pointer or the keyboard focus. Put it
 * around anything that shows books and mark each place of a book with `data-book="<id>"`.
 */
@Directive({
  selector: '[bbShines]',
  host: {
    '(pointerover)': 'light($event.target)',
    '(pointerleave)': 'room.rest()',
    '(focusin)': 'light($event.target)',
    '(focusout)': 'room.rest()',
  },
})
export class Shines {
  protected readonly room = inject(RoomLight);

  /** Every book that is marked inside the element. */
  readonly books = input.required<readonly ColoredBook[]>({ alias: 'bbShines' });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.room.rest());
  }

  protected light(target: EventTarget | null): void {
    const id = (target as Element).closest<HTMLElement>('[data-book]')?.dataset['book'];
    const book = id && this.books().find((known) => known.id === id);
    if (book) this.room.shine(bookColors(book).c2);
    else this.room.rest();
  }
}
