import { ChangeDetectionStrategy, Component, type TemplateRef, input } from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';

import { genreLabel } from '../../core/books/genres';
import type { ShelfLookup } from '../../core/books/shelf-lookup';
import { BookObject } from './book';
import { OwnerCount } from './book-facts';
import type { BookItem, BookItemContext } from './book-list';
import { ShelfActions } from './shelf-actions';

/** The view "Lista": one line per book, for reading down a long shelf. */
@Component({
  selector: 'bb-book-rows',
  imports: [DecimalPipe, NgTemplateOutlet, RouterLink, BookObject, OwnerCount, ShelfActions],
  template: `
    <ul [attr.aria-label]="label()">
      @for (item of items(); track item.book.id) {
        @let book = item.book;
        <li
          [class.mine]="side()"
          [class.plain]="!shelf()"
          [class.lit]="lit() === book.id"
          [attr.data-book]="book.id"
        >
          <!-- the title is the link for the keyboard and screen readers -->
          <a
            class="cover bb-turns"
            [class.bb-lit]="lit() === book.id"
            [routerLink]="['/books', book.slug]"
            tabindex="-1"
            aria-hidden="true"
            ><bb-book [book]="book" [soon]="$index < 8"
          /></a>
          <div class="main">
            <a class="title" [routerLink]="['/books', book.slug]">{{ book.title }}</a>
            <span class="sub"
              >{{ book.authors.join(', ') }}
              @if (book.edition) {
                <span class="edition">{{ book.edition }}</span>
              }
              @if (!side() && note(); as template) {
                <span class="note"
                  ><ng-container *ngTemplateOutlet="template; context: { $implicit: item }"
                /></span>
              }
            </span>
          </div>
          @if (side(); as template) {
            <div class="side">
              <ng-container *ngTemplateOutlet="template; context: { $implicit: item }" />
            </div>
          } @else {
            <span class="genres">{{ genresOf(book.genres) }}</span>
            <span class="rating">
              @if (book.avg_rating) {
                <i aria-hidden="true">★</i>&ngsp;<span class="sr-only" i18n="@@catalogue.avg"
                  >Prosečna ocena</span
                >&ngsp;{{ book.avg_rating | number: '1.1-1' }}
              } @else {
                <small i18n="@@list.unrated">bez ocena</small>
              }
            </span>
            <span class="owners">
              @if (book.owner_count !== undefined) {
                <bb-owner-count [value]="book.owner_count" />
              }
            </span>
          }
          @if (shelf(); as shelf) {
            <bb-shelf-actions
              class="actions"
              look="row"
              [book]="book"
              [status]="shelf.of(book.id)"
              (changed)="shelf.set(book.id, $event.status)"
            />
          }
        </li>
      }
    </ul>
  `,
  styleUrl: './book-rows.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookRows {
  readonly items = input.required<readonly BookItem[]>();
  readonly label = input.required<string>();
  readonly lit = input<string | null>(null);
  readonly shelf = input<ShelfLookup | null>(null);
  // the page's templates get the page's own item type (see BookList)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly note = input<TemplateRef<BookItemContext<any>> | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly side = input<TemplateRef<BookItemContext<any>> | null>(null);

  protected genresOf(genres: readonly string[]): string {
    return genres.slice(0, 2).map(genreLabel).join(', ');
  }
}
