import {
  ChangeDetectionStrategy,
  Component,
  type TemplateRef,
  booleanAttribute,
  input,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import type { ShelfLookup } from '../../core/books/shelf-lookup';
import { BookObject } from './book';
import { AvgRating, OwnerCount } from './book-facts';
import type { BookItem, BookItemContext } from './book-list';
import { ShelfActions } from './shelf-actions';

/**
 * The view "Korice": covers as large as the page allows, each a book that turns in 3D. With
 * `strip` they stay in one line that scrolls sideways (a short choice on another page).
 */
@Component({
  selector: 'bb-book-gallery',
  imports: [NgTemplateOutlet, RouterLink, AvgRating, BookObject, OwnerCount, ShelfActions],
  template: `
    <ul [attr.aria-label]="label()" [class.strip]="strip()">
      @for (item of items(); track item.book.id) {
        @let book = item.book;
        <li
          class="bb-turns"
          [class.bb-lit]="lit() === book.id"
          [attr.data-book]="book.id"
          [style.--c2]="book.cover_c2"
        >
          <a class="link" [routerLink]="['/books', book.slug]">
            <bb-book [book]="book" [soon]="!strip() && $index < 6" />
            <span class="title">{{ book.title }}</span>
          </a>
          @if (!sameBook()) {
            <span class="author">{{ book.authors.join(', ') }}</span>
          }
          @if (book.edition) {
            <span class="edition">{{ book.edition }}</span>
          }
          @if (note(); as template) {
            <span class="note"
              ><ng-container *ngTemplateOutlet="template; context: { $implicit: item }"
            /></span>
          } @else if (book.owner_count !== undefined) {
            <span class="meta"
              ><bb-avg-rating [value]="book.avg_rating ?? null" /><bb-owner-count
                [value]="book.owner_count"
            /></span>
          }
          @if (shelf(); as shelf) {
            <bb-shelf-actions
              class="actions"
              look="cover"
              [book]="book"
              [status]="shelf.of(book.id)"
              (changed)="shelf.set(book.id, $event.status)"
            />
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './book-gallery.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookGallery {
  readonly items = input.required<readonly BookItem[]>();
  readonly label = input.required<string>();
  readonly strip = input(false, { transform: booleanAttribute });
  /** The items are editions of one book: the author under each says nothing. */
  readonly sameBook = input(false, { transform: booleanAttribute });
  readonly lit = input<string | null>(null);
  readonly shelf = input<ShelfLookup | null>(null);
  // the page's template gets the page's own item type (see BookList)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly note = input<TemplateRef<BookItemContext<any>> | null>(null);
}
