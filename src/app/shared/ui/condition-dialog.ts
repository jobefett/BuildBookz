import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { type Observable } from 'rxjs';

import { conditionLabel } from '../../core/books/condition-labels';
import type { Condition } from '../../core/books/conditions';
import { type MyEntry, Shelf, type ShelfChange } from '../../core/books/shelf';
import type { CoverBook } from './book-cover';
import { ConditionPicker } from './condition-picker';
import { DialogBook } from './dialog-book';
import { Toasts } from './toast';

export interface ConditionDialogData {
  /** The reader's own copy. */
  book: CoverBook;
  condition: Condition | null;
  /** The copy is already offered for trade: the dialog changes its condition or withdraws it. */
  offered: boolean;
}

/** Opens the dialog; emits the changed copy, or undefined when nothing changed. */
export function openConditionDialog(
  dialog: Dialog,
  data: ConditionDialogData,
): Observable<MyEntry | undefined> {
  return dialog.open<MyEntry, ConditionDialogData>(ConditionDialog, {
    data,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'condition-title',
    autoFocus: `#condition-${data.condition ?? 'like_new'}`,
  }).closed;
}

/**
 * Offers the reader's own copy for trade, which needs its condition; for a copy that is offered
 * already, changes the condition or takes the offer back (the condition stays with the copy).
 */
@Component({
  selector: 'bb-condition-dialog',
  imports: [ConditionPicker, DialogBook],
  template: `
    <form (submit)="$event.preventDefault(); save()" novalidate>
      <bb-dialog-book [book]="data.book">
        <h2 id="condition-title">
          @if (data.offered) {
            <ng-container i18n="@@condition.title">Stanje tvog primerka</ng-container>
          } @else {
            <ng-container i18n="@@condition.offer">Ponudi za razmenu</ng-container>
          }
        </h2>
        <p>{{ about }}</p>
      </bb-dialog-book>
      <bb-condition-picker class="mt-5.5" [(value)]="condition" [missing]="missing()" />
      @if (failed()) {
        <p class="bb-notice" data-tone="error" role="alert" i18n="@@book.toast.failed">
          Nije uspelo. Pokušaj ponovo.
        </p>
      }
      <div class="mt-5 flex flex-wrap gap-2.5">
        <button type="submit" class="bb-btn bb-btn-primary" [disabled]="busy()">
          @if (data.offered) {
            <ng-container i18n="@@condition.save">Sačuvaj</ng-container>
          } @else {
            <ng-container i18n="@@condition.offerNow">Ponudi</ng-container>
          }
        </button>
        <button
          type="button"
          class="bb-btn bb-btn-ghost"
          (click)="ref.close()"
          i18n="@@dialog.cancel"
        >
          Otkaži
        </button>
        @if (data.offered) {
          <button
            type="button"
            class="bb-btn bb-btn-ghost sm:ml-auto"
            [disabled]="busy()"
            (click)="withdraw()"
            i18n="@@condition.withdraw"
          >
            Povuci iz razmene
          </button>
        }
      </div>
    </form>
  `,
  host: { class: 'bb-dialog block max-w-[500px]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConditionDialog {
  protected readonly ref = inject<DialogRef<MyEntry>>(DialogRef);
  protected readonly data = inject<ConditionDialogData>(DIALOG_DATA);
  private readonly shelf = inject(Shelf);
  private readonly toasts = inject(Toasts);

  protected readonly about = [this.data.book.title, ...this.data.book.authors].join(', ');
  protected readonly condition = signal(this.data.condition);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected save(): Promise<void> | undefined {
    const condition = this.condition();
    if (!condition) {
      this.missing.set(true);
      return undefined;
    }
    return this.change(
      { condition, available_for_trade: true },
      this.data.offered
        ? $localize`:@@condition.toast.saved:Stanje je sačuvano: ${conditionLabel(condition)}:condition:.`
        : $localize`:@@condition.toast.offered:„${this.data.book.title}:title:“ se sada nudi za razmenu.`,
    );
  }

  protected withdraw(): Promise<void> {
    return this.change(
      { available_for_trade: false },
      $localize`:@@condition.toast.withdrawn:„${this.data.book.title}:title:“ se više ne nudi za razmenu.`,
    );
  }

  private async change(values: ShelfChange, message: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const entry = await this.shelf.update(this.data.book.id, values).catch(() => null);
    this.busy.set(false);
    if (!entry) {
      this.failed.set(true);
      return;
    }
    this.toasts.show(message);
    this.ref.close(entry);
  }
}
