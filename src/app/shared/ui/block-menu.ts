import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { LucideEllipsis } from '@lucide/angular';

import { Badges } from '../../core/social/badges';
import { Blocks } from '../../core/social/blocks';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { Toasts } from './toast';

export interface BlockReader {
  id: string;
  username: string;
  display_name: string;
}

const BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/**
 * "⋯" next to another reader (profile, conversation): Block (after a confirmation that says
 * what blocking ends) or Unblock. Only for signed-in readers; the blocked reader is not told.
 */
@Component({
  selector: 'bb-block-menu',
  imports: [CdkMenu, CdkMenuItem, CdkMenuTrigger, LucideEllipsis],
  template: `
    <button
      type="button"
      class="bb-icon-btn"
      [disabled]="busy()"
      [cdkMenuTriggerFor]="menu"
      [cdkMenuPosition]="belowEnd"
    >
      <svg lucideEllipsis class="size-[21px]" aria-hidden="true"></svg>
      <span class="sr-only" i18n="@@block.more">Još radnji za {{ name() }}</span>
    </button>
    <ng-template #menu>
      <div class="bb-menu" cdkMenu>
        @if (blocked()) {
          <button type="button" class="bb-menu-item" cdkMenuItem (cdkMenuItemTriggered)="unblock()">
            <ng-container i18n="@@block.unblock">Odblokiraj</ng-container>
          </button>
        } @else {
          <button type="button" class="bb-menu-item" cdkMenuItem (cdkMenuItemTriggered)="block()">
            <ng-container i18n="@@block.block">Blokiraj</ng-container>
          </button>
        }
      </div>
    </ng-template>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BlockMenu {
  private readonly blocks = inject(Blocks);
  private readonly badges = inject(Badges);
  private readonly dialog = inject(Dialog);
  private readonly toasts = inject(Toasts);

  readonly reader = input.required<BlockReader>();
  /** Whether the signed-in reader has blocked this reader. */
  readonly blocked = input(false);
  /** The new state after blocking (true) or unblocking (false) succeeded. */
  readonly changed = output<boolean>();

  protected readonly belowEnd = BELOW_END;
  protected readonly busy = signal(false);

  protected name(): string {
    return this.reader().display_name || this.reader().username;
  }

  protected block(): void {
    const name = this.name();
    const data: ConfirmData = {
      title: $localize`:@@block.confirm.title:Blokirati ${name}:name:?`,
      message: $localize`:@@block.confirm.message:Prijateljstvo i zahtevi na čekanju između vas se brišu. Nijedno od vas više ne može drugom da piše ni da šalje zahteve za prijateljstvo i razmenu. ${name}:name: neće dobiti obaveštenje.`,
      confirm: $localize`:@@block.confirm.yes:Blokiraj`,
    };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe((yes) => {
      if (!yes) return;
      void this.run(
        () => this.blocks.block(this.reader().id),
        true,
        $localize`:@@block.toast.blocked:Blokirano: ${name}:name:`,
      );
    });
  }

  protected unblock(): Promise<void> {
    return this.run(
      () => this.blocks.unblock(this.reader().id),
      false,
      $localize`:@@block.toast.unblocked:Odblokirano: ${this.name()}:name:`,
    );
  }

  private async run(action: () => Promise<boolean>, next: boolean, message: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      if (await action().catch(() => false)) {
        this.changed.emit(next);
        this.toasts.show(message);
        // blocking deletes friend requests and ends trade requests
        this.badges.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
