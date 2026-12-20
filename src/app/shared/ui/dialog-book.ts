import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { BookCover, type CoverBook } from './book-cover';

/** The head of a dialog about one book: its cover next to the dialog's own title and text. */
@Component({
  selector: 'bb-dialog-book',
  imports: [BookCover],
  template: `
    <bb-book-cover [book]="book()" decorative />
    <div class="text"><ng-content /></div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: 58px minmax(0, 1fr);
      align-items: center;
      gap: 18px;
    }
    .text ::ng-deep h2 {
      font-size: 25px;
      line-height: 1.2;
      letter-spacing: -0.018em;
    }
    .text ::ng-deep p {
      margin-top: 4px;
      color: var(--bb-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogBook {
  readonly book = input.required<CoverBook>();
}
