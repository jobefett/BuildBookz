import type { DestroyRef } from '@angular/core';
import type { Dialog } from '@angular/cdk/dialog';
import { firstValueFrom } from 'rxjs';

import type { ReportTarget } from '../../core/reports/reports';

/**
 * Opens "Prijavi …"; resolves to true when the reader then wants to block the author. The dialog
 * is loaded only now: most visits never open one. It does not open when the button's page is gone
 * by then, or when a second click has already opened it.
 */
export async function openReportDialog(
  dialog: Dialog,
  button: DestroyRef,
  target: ReportTarget,
): Promise<boolean> {
  const { ReportDialog } = await import('./report-dialog');
  if (button.destroyed || dialog.openDialogs.length) return false;
  const ref = dialog.open<boolean, ReportTarget>(ReportDialog, {
    data: target,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'report-title',
    autoFocus: 'dialog',
  });
  return (await firstValueFrom(ref.closed, { defaultValue: false })) ?? false;
}
