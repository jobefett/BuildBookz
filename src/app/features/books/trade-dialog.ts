import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';

import { Trades } from '../../core/social/trades';
import { TRADE_NOTE_MAX, tradeRequestSchema } from '../../core/validation/schemas';
import { Toasts } from '../../shared/ui/toast';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

export interface TradeDialogData {
  book: { id: string; title: string };
  owner: { id: string; name: string };
}

/**
 * Ask an owner for a book they offer for trade: optionally offer one of the reader's own trade
 * books in return, and write a short note. Closes with true once the request is stored.
 */
@Component({
  selector: 'app-trade-dialog',
  imports: [ReactiveFormsModule, LucideX],
  template: `
    <div class="relative">
      <h2 id="trade-title" class="pr-8 text-[26px] font-medium" i18n="@@trade.title">
        Zatraži razmenu
      </h2>
      <button
        type="button"
        class="bb-icon-btn absolute -top-2 -right-2 bg-surface-2 transition-transform hover:rotate-90"
        (click)="ref.close(false)"
        i18n-aria-label="@@dialog.close"
        aria-label="Zatvori"
      >
        <svg lucideX class="size-5" aria-hidden="true"></svg>
      </button>
      <p class="mt-2 text-muted" i18n="@@trade.lead">
        Tražiš „{{ data.book.title }}“ od {{ data.owner.name }}. Kad prihvati, videćete kontakt
        jedno drugog.
      </p>

      <form [formGroup]="form" (ngSubmit)="send()" novalidate>
        <label class="bb-field">
          <span i18n="@@trade.field.offered">U zamenu nudim</span>
          <select id="trade-offered" formControlName="offered">
            <option value="" i18n="@@trade.field.nothing">Ništa (samo pitam)</option>
            @for (book of myBooks.value() ?? []; track book.id) {
              <option [value]="book.id">{{ book.title }}</option>
            }
          </select>
          @if (myBooks.hasValue() && !myBooks.value().length) {
            <small i18n="@@trade.field.noBooks"
              >Nemaš knjiga ponuđenih za razmenu; možeš ih ponuditi na stranici knjige.</small
            >
          }
        </label>
        <label class="bb-field">
          <span i18n="@@trade.field.note">Poruka (nije obavezna)</span>
          <textarea
            id="trade-note"
            formControlName="note"
            rows="3"
            [attr.maxlength]="max"
            [attr.aria-invalid]="!!errorOf(form.controls.note)"
          ></textarea>
          @if (errorOf(form.controls.note); as message) {
            <small class="bb-error">{{ message }}</small>
          }
        </label>

        @if (failed()) {
          <p class="bb-notice" data-tone="error" role="alert" i18n="@@trade.error">
            Zahtev nije poslat. Možda je knjiga u međuvremenu sklonjena iz razmene ili je zahtev već
            poslat. Probaj ponovo za koji trenutak.
          </p>
        }

        <div class="mt-5 flex flex-wrap justify-end gap-2.5">
          <button type="button" class="bb-btn" (click)="ref.close(false)">
            <ng-container i18n="@@dialog.cancel">Otkaži</ng-container>
          </button>
          <button
            type="submit"
            class="bb-btn bb-btn-primary"
            [disabled]="busy()"
            i18n="@@trade.send"
          >
            Pošalji zahtev
          </button>
        </div>
      </form>
    </div>
  `,
  host: { class: 'bb-dialog block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TradeDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<TradeDialogData>(DIALOG_DATA);
  private readonly trades = inject(Trades);
  private readonly toasts = inject(Toasts);

  protected readonly errorOf = errorOf;
  protected readonly max = TRADE_NOTE_MAX;
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  /** The reader's own trade books, minus the one asked for. */
  protected readonly myBooks = resource({
    loader: async () =>
      (await this.trades.myTradeBooks()).filter((book) => book.id !== this.data.book.id),
  });

  protected readonly form = inject(NonNullableFormBuilder).group({
    offered: [''],
    note: ['', zodValidator(tradeRequestSchema.shape.note)],
  });

  protected async send(): Promise<void> {
    this.form.markAllAsTouched();
    const parsed = tradeRequestSchema.safeParse(this.form.getRawValue());
    if (!parsed.success || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const ok = await this.trades
      .request({
        ownerId: this.data.owner.id,
        bookId: this.data.book.id,
        offeredBookId: parsed.data.offered || null,
        note: parsed.data.note,
      })
      .catch(() => false);
    this.busy.set(false);
    if (!ok) {
      this.failed.set(true);
      return;
    }
    this.toasts.show($localize`:@@trade.sent:Zahtev za razmenu je poslat.`);
    this.ref.close(true);
  }
}
