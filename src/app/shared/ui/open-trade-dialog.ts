import type { DestroyRef } from '@angular/core';
import type { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';

import type { TradeDialogData } from './trade-dialog';

/**
 * Opens the trade dialog; resolves to true once the request or offer is stored. The dialog, with
 * its form and validation, is loaded only now: most visits never open one. It does not open when
 * the button's page is gone by then, or when a second click has already opened it.
 */
export async function openTradeDialog(
  dialog: Dialog,
  button: DestroyRef,
  data: TradeDialogData,
): Promise<boolean> {
  const { TradeDialog } = await import('./trade-dialog');
  if (button.destroyed || dialog.openDialogs.length) return false;
  const ref = dialog.open<boolean, TradeDialogData>(TradeDialog, {
    data,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'trade-title',
    autoFocus:
      data.mode === 'ask'
        ? '#trade-offered'
        : data.condition
          ? '#trade-note'
          : '#condition-like_new',
  });
  return (await firstValueFrom(ref.closed, { defaultValue: false })) ?? false;
}
