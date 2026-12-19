import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import type { PagedList } from '../../core/data/paged';
import type { BookReviewed } from '../../core/readers/readers';
import { BookObject } from './book';
import { LoadMore } from './load-more';
import { Skeleton } from './skeleton';
import { Stars } from './stars';

/** The reviews one reader wrote, as quotes next to the books they are about. */
@Component({
  selector: 'bb-book-reviews',
  imports: [DatePipe, RouterLink, BookObject, LoadMore, Skeleton, Stars],
  template: `
    @if (list().items().length) {
      <div class="quotes">
        @for (review of list().items(); track review.book.id) {
          <figure>
            <a
              class="bb-turns"
              [routerLink]="['/books', review.book.slug]"
              tabindex="-1"
              aria-hidden="true"
              ><bb-book [book]="review.book"
            /></a>
            <div>
              <blockquote>{{ review.body }}</blockquote>
              <figcaption>
                <a [routerLink]="['/books', review.book.slug]">{{ review.book.title }}</a>
                <bb-stars [value]="review.rating" />
                <time [attr.datetime]="review.created_at">{{
                  review.created_at | date: 'mediumDate'
                }}</time>
              </figcaption>
            </div>
          </figure>
        }
      </div>
    } @else if (list().ready()) {
      <p class="max-w-[460px] text-muted" i18n="@@profile.noReviews">Još nema recenzija.</p>
    } @else if (list().pending()) {
      <bb-skeleton kind="text" [rows]="3" />
    }
    <bb-load-more [list]="list()" skeleton="text" />
  `,
  styles: `
    :host {
      display: block;
    }
    .quotes {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 440px), 1fr));
      gap: 36px 48px;
    }
    figure {
      display: grid;
      grid-template-columns: 84px minmax(0, 1fr);
      align-items: start;
      gap: 24px;
      margin: 0;
      max-width: 640px;
    }
    blockquote {
      margin: 0;
      font: 400 18px / 1.55 var(--font-voice);
      overflow-wrap: break-word;
      white-space: pre-line;
    }
    figcaption {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
      margin-top: 12px;
      color: var(--bb-muted);
      font-size: 14px;
    }
    figcaption a {
      color: var(--bb-ink);
      font-weight: 600;
      text-decoration: none;
    }
    figcaption a:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    @media (max-width: 560px) {
      figure {
        grid-template-columns: 64px minmax(0, 1fr);
        gap: 18px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookReviews {
  readonly list = input.required<PagedList<BookReviewed>>();
}
