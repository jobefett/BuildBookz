import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { PagedList } from '../../core/data/paged';
import { Skeleton, type SkeletonKind } from './skeleton';

/**
 * "Show more" under a paged list: skeleton rows while the next page loads, and after a failed
 * page an offer to try again.
 */
@Component({
  selector: 'bb-load-more',
  imports: [Skeleton],
  template: `
    @let paged = list();
    @if (paged.failed()) {
      <p class="mt-8 flex flex-wrap items-center gap-3 text-sm text-muted" role="alert">
        <span i18n="@@list.failed">Učitavanje nije uspelo.</span>
        <button type="button" class="bb-btn bb-btn-sm" (click)="paged.retry()" i18n="@@list.retry">
          Pokušaj ponovo
        </button>
      </p>
    } @else {
      @if (paged.loadingMore()) {
        <bb-skeleton class="mt-6.5" [kind]="skeleton()" [rows]="2" />
      }
      @if (paged.hasMore()) {
        <!-- aria-disabled, not disabled: the button keeps keyboard focus while the page loads -->
        <button
          type="button"
          class="bb-btn mt-8"
          [attr.aria-disabled]="paged.loading() || null"
          (click)="paged.more()"
          i18n="@@list.more"
        >
          Prikaži još
        </button>
      }
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoadMore {
  readonly list = input.required<PagedList<unknown>>();
  /** The shape of the list's rows. */
  readonly skeleton = input<SkeletonKind>('book');
}
