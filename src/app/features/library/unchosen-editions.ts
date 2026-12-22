import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  output,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import type { ListBook } from '../../core/books/books';
import { Shelf } from '../../core/books/shelf';
import { pagedResource } from '../../core/data/paged';
import { LoadMore } from '../../shared/ui/load-more';
import { openEditionDialog } from '../../shared/ui/open-edition-dialog';

const PAGE = 20;

/**
 * The books the reader put on their shelf without saying which edition they have ("Izaberi
 * izdanje kasnije"), folded away until they have the time. Nothing shows when there are none.
 */
@Component({
  selector: 'app-unchosen-editions',
  imports: [LoadMore, RouterLink],
  template: `
    @if (list.total(); as count) {
      <details>
        <summary i18n="@@library.unchosen">
          Izdanje još nije izabrano:
          {{ count }} {count, plural, one {knjiga} few {knjige} other {knjiga}}
        </summary>
        <p i18n="@@library.unchosen.why">
          Po izdanju drugi čitaoci znaju koji prevod i koje korice imaš. Izaberi ga kad stigneš.
        </p>
        <ul>
          @for (entry of list.items(); track entry.book.id) {
            <li>
              <span>
                <a [routerLink]="['/books', entry.book.slug]">{{ entry.book.title }}</a>
                <small>{{ entry.book.authors.join(', ') }}</small>
              </span>
              <button type="button" class="bb-btn bb-btn-sm" (click)="choose(entry.book)">
                <ng-container i18n="@@book.chooseEdition">Izaberi izdanje</ng-container>
                <span class="sr-only">: {{ entry.book.title }}</span>
              </button>
            </li>
          }
        </ul>
        <bb-load-more [list]="list" />
      </details>
    }
  `,
  styles: `
    details {
      max-width: 760px;
      margin-top: 18px;
      border-radius: var(--bb-radius);
      background: var(--bb-surface-2);
      color: var(--bb-ink-2);
      font-size: 14.5px;
    }
    summary {
      padding: 11px 14px;
      border-radius: inherit;
      cursor: pointer;
      font-weight: 550;
    }
    summary:hover {
      color: var(--bb-ink);
    }
    p {
      padding: 0 14px 6px;
    }
    ul {
      padding: 0 14px 8px;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 9px 0;
      border-top: 1px solid var(--bb-line);
    }
    li a {
      color: var(--bb-ink);
      font: 600 16px/1.3 var(--font-voice);
    }
    li small {
      display: block;
      font-size: 13.5px;
    }
    bb-load-more {
      display: block;
      padding: 0 14px 14px;
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnchosenEditions {
  private readonly shelf = inject(Shelf);
  private readonly auth = inject(Auth);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);

  /** The reader's copy is another edition now. */
  readonly changed = output<void>();

  private readonly me = computed(() => this.auth.user()?.id);
  protected readonly list = pagedResource({
    params: () => this.me(),
    pageSize: PAGE,
    load: (me, page) => this.shelf.entries(me, { unchosen: true, sort: 'added' }, page),
  });

  /** A book was added or removed on the page around. */
  reload(): void {
    this.list.reload();
  }

  protected async choose(book: ListBook): Promise<void> {
    const edition = await openEditionDialog(this.dialog, this.destroyRef, {
      mode: 'change',
      book,
      bookId: book.id,
    }).catch(() => null);
    if (!edition) return;
    this.list.reload();
    this.changed.emit();
  }
}
