import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { PagedList } from '../../core/data/paged';

/** "Show more" under a paged list; after a failed page it offers to try again. */
@Component({
  selector: 'bb-load-more',
  template: `
    @let paged = list();
    @if (paged.failed()) {
      <p class="mt-8 flex flex-wrap items-center gap-3 text-sm text-muted" role="alert">
        <span i18n="@@list.failed">Učitavanje nije uspelo.</span>
        <button type="button" class="bb-btn bb-btn-sm" (click)="paged.retry()" i18n="@@list.retry">
          Pokušaj ponovo
        </button>
      </p>
    } @else if (paged.hasMore()) {
      <button
        type="button"
        class="bb-btn mt-8"
        [disabled]="paged.loading()"
        [attr.aria-busy]="paged.loading()"
        (click)="paged.more()"
        i18n="@@list.more"
      >
        Prikaži još
      </button>
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadMore {
  readonly list = input.required<PagedList<unknown>>();
}
