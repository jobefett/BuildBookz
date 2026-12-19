import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';

export interface ConfirmData {
  title: string;
  message: string;
  confirm: string;
}

/** A yes/no question; closes with true when the reader confirms. */
@Component({
  selector: 'bb-confirm-dialog',
  template: `
    <h2 id="confirm-title" class="text-[25px] leading-tight tracking-[-0.018em]">
      {{ data.title }}
    </h2>
    <p class="mt-3 text-muted">{{ data.message }}</p>
    <div class="mt-7 flex justify-end gap-2.5">
      <button
        type="button"
        class="bb-btn bb-btn-ghost"
        (click)="ref.close(false)"
        i18n="@@confirm.cancel"
      >
        Odustani
      </button>
      <button type="button" class="bb-btn bb-btn-primary" (click)="ref.close(true)">
        {{ data.confirm }}
      </button>
    </div>
  `,
  host: { class: 'bb-dialog block max-w-[440px]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
}
