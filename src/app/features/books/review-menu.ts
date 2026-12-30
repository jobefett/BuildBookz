import { ChangeDetectionStrategy, Component, DestroyRef, inject, input } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { LucideDynamicIcon } from '@lucide/angular';

import type { BookReview } from '../../core/books/books';
import { BlockReader } from '../../shared/ui/block-reader';
import { MENU_BELOW_END, MORE_ICON } from '../../shared/ui/more-menu';
import { openReportDialog } from '../../shared/ui/open-report-dialog';

/** "⋯" at the end of another reader's review: report it. */
@Component({
  selector: 'app-review-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, LucideDynamicIcon],
  template: `
    <button
      type="button"
      class="bb-icon-btn -my-1.5"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="belowEnd"
    >
      <svg [lucideIcon]="more" class="size-[21px]" aria-hidden="true"></svg>
      <span class="sr-only" i18n="@@book.review.more">Još radnji za recenziju: {{ name() }}</span>
    </button>
    <ng-template #menu>
      <div class="bb-menu" cdkMenu>
        <button type="button" class="bb-menu-item" cdkMenuItem (cdkMenuItemTriggered)="report()">
          <ng-container i18n="@@report.review">Prijavi recenziju</ng-container>
        </button>
      </div>
    </ng-template>
  `,
  host: { class: 'ml-auto' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewMenu {
  private readonly blocking = inject(BlockReader);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly review = input.required<BookReview>();
  readonly book = input.required<{ id: string; title: string }>();

  protected readonly more = MORE_ICON;
  protected readonly belowEnd = MENU_BELOW_END;

  protected name(): string {
    const { display_name, username } = this.review().reader;
    return display_name || username || '';
  }

  protected async report(): Promise<void> {
    const { reader, body } = this.review();
    const { id, title } = this.book();
    const block = await openReportDialog(this.dialog, this.destroyRef, {
      kind: 'review',
      author: { id: reader.id, name: this.name() },
      book: { id, title },
      text: body ?? '',
    });
    if (block) await this.blocking.block(reader.id, this.name());
  }
}
