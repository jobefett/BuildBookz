import { Injectable, inject } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';

import { Badges } from '../../core/social/badges';
import { Blocks } from '../../core/social/blocks';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { Toasts } from './toast';

/** Blocks and unblocks a reader, with the question before it and the message after it. */
@Injectable({ providedIn: 'root' })
export class BlockReader {
  private readonly blocks = inject(Blocks);
  private readonly badges = inject(Badges);
  private readonly dialog = inject(Dialog);
  private readonly toasts = inject(Toasts);

  /** Says what blocking ends and asks; true once the reader is blocked. */
  async block(id: string, name: string): Promise<boolean> {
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
    if (!(await firstValueFrom(ref.closed, { defaultValue: false }))) return false;
    return this.done(
      this.blocks.block(id),
      $localize`:@@block.toast.blocked:Blokirano: ${name}:name:`,
    );
  }

  unblock(id: string, name: string): Promise<boolean> {
    return this.done(
      this.blocks.unblock(id),
      $localize`:@@block.toast.unblocked:Odblokirano: ${name}:name:`,
    );
  }

  private async done(action: Promise<boolean>, message: string): Promise<boolean> {
    const ok = await action.catch(() => false);
    this.toasts.show(ok ? message : $localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
    // blocking deletes friend requests and ends trade requests
    if (ok) this.badges.refresh();
    return ok;
  }
}
