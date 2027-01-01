import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import { LucideDynamicIcon } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import type { ReportTarget } from '../../core/reports/reports';
import { BlockReader } from './block-reader';
import { MENU_BELOW_END, MORE_ICON } from './more-menu';
import { openReportDialog } from './open-report-dialog';

export interface MenuReader {
  id: string;
  username: string;
  display_name: string;
  /** "O meni": the dialog for a report shows it. */
  bio?: string | null;
}

/**
 * "⋯" next to another reader (profile, conversation): report the profile, and for signed-in
 * readers block (after a confirmation that says what blocking ends) or unblock. The other
 * reader is told of neither.
 */
@Component({
  selector: 'bb-reader-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, LucideDynamicIcon],
  template: `
    <button
      type="button"
      class="bb-icon-btn"
      [disabled]="busy()"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="belowEnd"
    >
      <svg [lucideIcon]="more" class="size-[21px]" aria-hidden="true"></svg>
      <span class="sr-only" i18n="@@block.more">Još radnji za {{ name() }}</span>
    </button>
    <ng-template #menu>
      <div class="bb-menu" cdkMenu>
        <button type="button" class="bb-menu-item" cdkMenuItem (cdkMenuItemTriggered)="report()">
          <ng-container i18n="@@report.profile">Prijavi profil</ng-container>
        </button>
        @if (auth.signedIn()) {
          @if (blocked()) {
            <button
              type="button"
              class="bb-menu-item"
              cdkMenuItem
              (cdkMenuItemTriggered)="unblock()"
            >
              <ng-container i18n="@@block.unblock">Odblokiraj</ng-container>
            </button>
          } @else {
            <button type="button" class="bb-menu-item" cdkMenuItem (cdkMenuItemTriggered)="block()">
              <ng-container i18n="@@block.block">Blokiraj</ng-container>
            </button>
          }
        }
      </div>
    </ng-template>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderMenu {
  protected readonly auth = inject(Auth);
  private readonly blocking = inject(BlockReader);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly reader = input.required<MenuReader>();
  /** Whether the signed-in reader has blocked this reader. */
  readonly blocked = input(false);
  /** The new state after blocking (true) or unblocking (false) succeeded. */
  readonly changed = output<boolean>();

  protected readonly more = MORE_ICON;
  protected readonly belowEnd = MENU_BELOW_END;
  protected readonly busy = signal(false);

  protected name(): string {
    return this.reader().display_name || this.reader().username;
  }

  /** Opens the dialog for a report, of the profile or of something else by the same reader. */
  async report(target?: ReportTarget): Promise<void> {
    const { id, username, bio } = this.reader();
    const profile: ReportTarget = {
      kind: 'profile',
      author: { id, name: this.name() },
      text: bio || `@${username}`,
    };
    const block = await openReportDialog(this.dialog, this.destroyRef, target ?? profile);
    if (block && !this.blocked()) await this.block();
  }

  protected block(): Promise<void> {
    return this.run(() => this.blocking.block(this.reader().id, this.name()), true);
  }

  protected unblock(): Promise<void> {
    return this.run(() => this.blocking.unblock(this.reader().id, this.name()), false);
  }

  private async run(action: () => Promise<boolean>, next: boolean): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (await action()) this.changed.emit(next);
    } finally {
      this.busy.set(false);
    }
  }
}
