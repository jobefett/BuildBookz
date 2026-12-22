import type { DestroyRef } from '@angular/core';
import type { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';

import type { EditionDialogData, ShelvedEdition } from './edition-dialog';

export type { EditionDialogData, ShelvedEdition } from './edition-dialog';

/**
 * Opens the dialog with a book's editions; resolves to the edition that is on the reader's shelf
 * after it, or null when nothing changed. Like the trade dialog it is loaded only now, and does
 * not open when the button's page is gone by then or another dialog is open.
 */
export async function openEditionDialog(
  dialog: Dialog,
  button: DestroyRef,
  data: EditionDialogData,
): Promise<ShelvedEdition | null> {
  const { EditionDialog } = await import('./edition-dialog');
  if (button.destroyed || dialog.openDialogs.length) return null;
  const ref = dialog.open<ShelvedEdition, EditionDialogData>(EditionDialog, {
    data,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'edition-title',
    autoFocus: 'dialog',
  });
  return (await firstValueFrom(ref.closed, { defaultValue: undefined })) ?? null;
}
