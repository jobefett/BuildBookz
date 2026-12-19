import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';
import { type Observable } from 'rxjs';

import { Trades } from '../../core/social/trades';
import { TRADE_NOTE_MAX, tradeRequestSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from '../forms/zod-validator';
import { Toasts } from './toast';

export interface TradeDialogData {
  /** ask: ask the owner for their trade book; offer: offer your own copy to a reader who wants it. */
  mode: 'ask' | 'offer';
  book: { id: string; title: string };
  /** The owner (ask) or the reader who wants the book (offer). */
  reader: { id: string; name: string };
}

/** Opens the trade dialog; emits true once the request or offer is stored. */
export function openTradeDialog(
  dialog: Dialog,
  data: TradeDialogData,
): Observable<boolean | undefined> {
  return dialog.open<boolean, TradeDialogData>(TradeDialog, {
    data,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'trade-title',
    autoFocus: data.mode === 'ask' ? '#trade-offered' : '#trade-note',
  }).closed;
}

/**
 * Ask an owner for a book they offer for trade (optionally offering one of the reader's own
 * trade books in return), or offer one's own copy to a reader who wishes for it; both with a
 * short note. Closes with true once the request is stored.
 */
@Component({
  selector: 'bb-trade-dialog',
  imports: [ReactiveFormsModule, LucideX],
  template: `
    <div class="relative">
      <h2 id="trade-title" class="pr-8 text-[26px] leading-tight tracking-[-0.018em]">
        @if (asking) {
          <ng-container i18n="@@trade.title">Zatraži razmenu</ng-container>
        } @else {
          <ng-container i18n="@@trade.offer.title">Ponudi razmenu</ng-container>
        }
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
      <p class="mt-2 text-muted">
        @if (asking) {
          <ng-container i18n="@@trade.lead"
            >Tražiš „{{ data.book.title }}“ od {{ data.reader.name }}. Kad prihvati, videćete
            kontakt jedno drugog.</ng-container
          >
        } @else {
          <ng-container i18n="@@trade.offer.lead"
            >{{ data.reader.name }} želi „{{ data.book.title }}“. Ponudi svoj primerak; kad
            prihvati, videćete kontakt jedno drugog.</ng-container
          >
        }
      </p>

      <form [formGroup]="form" (ngSubmit)="send()" novalidate>
        @if (asking) {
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
        }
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
          <p class="bb-notice" data-tone="error" role="alert">
            @if (asking) {
              <ng-container i18n="@@trade.error"
                >Zahtev nije poslat. Možda je knjiga u međuvremenu sklonjena iz razmene ili je
                zahtev već poslat. Probaj ponovo za koji trenutak.</ng-container
              >
            } @else {
              <ng-container i18n="@@trade.offer.error"
                >Ponuda nije poslata. Možda je knjiga u međuvremenu sklonjena sa liste želja ili je
                ponuda već poslata. Probaj ponovo za koji trenutak.</ng-container
              >
            }
          </p>
        }

        <div class="mt-5 flex flex-wrap justify-end gap-2.5">
          <button type="button" class="bb-btn" (click)="ref.close(false)">
            <ng-container i18n="@@dialog.cancel">Otkaži</ng-container>
          </button>
          <button type="submit" class="bb-btn bb-btn-primary" [disabled]="busy()">
            @if (asking) {
              <ng-container i18n="@@trade.send">Pošalji zahtev</ng-container>
            } @else {
              <ng-container i18n="@@trade.offer.send">Pošalji ponudu</ng-container>
            }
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
  protected readonly asking = this.data.mode === 'ask';
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  /** The reader's own trade books, minus the one asked for (only when asking). */
  protected readonly myBooks = resource({
    params: () => (this.asking ? this.data.book.id : undefined),
    loader: async ({ params: bookId }) =>
      (await this.trades.myTradeBooks()).filter((book) => book.id !== bookId),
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
    const { book, reader } = this.data;
    const stored = this.asking
      ? this.trades.request({
          ownerId: reader.id,
          bookId: book.id,
          offeredBookId: parsed.data.offered || null,
          note: parsed.data.note,
        })
      : this.trades.offer(reader.id, book.id, parsed.data.note);
    const ok = await stored.catch(() => false);
    this.busy.set(false);
    if (!ok) {
      this.failed.set(true);
      return;
    }
    this.toasts.show(
      this.asking
        ? $localize`:@@trade.sent:Zahtev za razmenu je poslat.`
        : $localize`:@@trade.offer.sent:Ponuda je poslata.`,
    );
    this.ref.close(true);
  }
}
