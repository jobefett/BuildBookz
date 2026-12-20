import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { DatePipe } from '@angular/common';

import type { LibraryEntry } from '../../core/books/shelf';
import type { ShelfLookup } from '../../core/books/shelf-lookup';
import type { PagedList } from '../../core/data/paged';
import { BookList, BookNote, BookSide } from './book-list';
import { ConditionTag } from './condition-tag';
import { LoadMore } from './load-more';
import { Stars } from './stars';

/**
 * The books of one part of a reader's shelf ("My library", a profile) in the chosen view, with
 * what their owner says about them: the rating under a cover (in the part "For trade" what the
 * copy is like), and in the list also whether the book is read, offered for trade and when it
 * was added.
 */
@Component({
  selector: 'bb-shelf-books',
  imports: [DatePipe, BookList, BookNote, BookSide, ConditionTag, LoadMore, Stars],
  template: `
    <bb-book-list
      [items]="list().items()"
      [label]="label()"
      [busy]="list().loading() && !list().loadingMore()"
      [shelf]="shelf()"
    >
      <ng-template [bbBookNote]="list().items()" let-entry>
        @if (offers()) {
          <bb-condition
            [value]="entry.condition"
            [mine]="mine() ? entry.book : null"
            (changed)="changed.emit()"
          />
        } @else if (entry.rating) {
          <bb-stars [value]="entry.rating" />
        }
      </ng-template>
      <ng-template [bbBookSide]="list().items()" let-entry>
        @if (entry.read) {
          <span class="bb-pill" i18n="@@shelf.read">Pročitano</span>
        }
        @if (entry.available_for_trade) {
          <span class="bb-pill bb-pill-accent" i18n="@@shelf.forTrade">Za razmenu</span>
          <bb-condition
            [value]="entry.condition"
            [mine]="mine() ? entry.book : null"
            (changed)="changed.emit()"
          />
        }
        @if (entry.rating) {
          <bb-stars [value]="entry.rating" />
        }
        <time class="max-sm:hidden" [attr.datetime]="entry.created_at">{{
          entry.created_at | date: 'mediumDate'
        }}</time>
      </ng-template>
    </bb-book-list>
    <bb-load-more [list]="list()" skeleton="books" />
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShelfBooks {
  readonly list = input.required<PagedList<LibraryEntry>>();
  /** The list's name for screen readers. */
  readonly label = input.required<string>();
  /** The signed-in reader's own statuses, for the shelf buttons; null: no buttons. */
  readonly shelf = input<ShelfLookup | null>(null);
  /** The shelf belongs to the signed-in reader, who may change what their copies are like. */
  readonly mine = input(false, { transform: booleanAttribute });
  /** Every book of this part is offered for trade. */
  readonly offers = input(false, { transform: booleanAttribute });
  /** The reader changed the condition of a copy or took an offer back. */
  readonly changed = output<void>();
}
