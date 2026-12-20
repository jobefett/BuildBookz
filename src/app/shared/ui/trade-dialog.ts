import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, Dialog, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';
import { type Observable } from 'rxjs';

import type { Condition } from '../../core/books/conditions';
import { Shelf } from '../../core/books/shelf';
import { Trades } from '../../core/social/trades';
import { TRADE_NOTE_MAX, tradeRequestSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from '../forms/zod-validator';
import type { CoverBook } from './book-cover';
import { ConditionPicker } from './condition-picker';
import { DialogBook } from './dialog-book';
import { Toasts } from './toast';

export interface TradeDialogData {
  /** ask: ask the owner for their trade book; offer: offer your own copy to a reader who wants it. */
  mode: 'ask' | 'offer';
  book: CoverBook;
  /** The owner (ask) or the reader who wants the book (offer). */
  reader: { id: string; name: string };
  /** offer: what the reader's own copy is like; the dialog asks when they never said it. */
  condition?: Condition | null;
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
    autoFocus:
      data.mode === 'ask'
        ? '#trade-offered'
        : data.condition
          ? '#trade-note'
          : '#condition-like_new',
  }).closed;
}

/**
 * Ask an owner for a book they offer for trade (optionally offering one of the reader's own
 * trade books in return), or offer one's own copy to a reader who wishes for it, saying what it
 * is like; both with a short note. Closes with true once the request is stored.
 */
@Component({
  selector: 'bb-trade-dialog',
  imports: [ReactiveFormsModule, LucideX, DialogBook, ConditionPicker],
  template: `
    <div class="relative">
      <bb-dialog-book class="pr-8" [book]="data.book">
        <h2 id="trade-title">
          @if (asking) {
            <ng-container i18n="@@trade.title">Zatraži razmenu</ng-container>
          } @else {
            <ng-container i18n="@@trade.offer.title">Ponudi razmenu</ng-container>
          }
        </h2>
        <p>{{ about }}</p>
      </bb-dialog-book>
      <button
        type="button"
        class="bb-icon-btn absolute -top-2 -right-2 bg-surface-2 transition-transform hover:rotate-90"
        (click)="ref.close(false)"
        i18n-aria-label="@@dialog.close"
        aria-label="Zatvori"
      >
        <svg lucideX class="size-5" aria-hidden="true"></svg>
      </button>
      <p class="mt-4 text-ink-2">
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
        @if (!asking && !data.condition) {
          <bb-condition-picker class="mt-5" [(value)]="condition" [missing]="missing()" />
        }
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

        <div class="mt-5 flex flex-wrap gap-2.5">
          <button type="submit" class="bb-btn bb-btn-primary" [disabled]="busy()">
            @if (asking) {
              <ng-container i18n="@@trade.send">Pošalji zahtev</ng-container>
            } @else {
              <ng-container i18n="@@trade.offer.send">Pošalji ponudu</ng-container>
            }
          </button>
          <button
            type="button"
            class="bb-btn bb-btn-ghost"
            (click)="ref.close(false)"
            i18n="@@dialog.cancel"
          >
            Otkaži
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
  private readonly shelf = inject(Shelf);
  private readonly toasts = inject(Toasts);

  protected readonly errorOf = errorOf;
  protected readonly max = TRADE_NOTE_MAX;
  protected readonly asking = this.data.mode === 'ask';
  protected readonly about = [this.data.book.title, ...this.data.book.authors].join(', ');
  protected readonly condition = signal<Condition | null>(this.data.condition ?? null);
  protected readonly missing = signal(false);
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
    this.missing.set(!this.asking && !this.condition());
    const parsed = tradeRequestSchema.safeParse(this.form.getRawValue());
    if (!parsed.success || this.missing() || this.busy()) return;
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
      : this.offer(parsed.data.note);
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

  /** The condition is stored first (the database refuses an offer without it), then the offer. */
  private async offer(note: string): Promise<boolean> {
    const { book, reader, condition } = this.data;
    const chosen = this.condition();
    if (chosen !== (condition ?? null)) {
      if (!(await this.shelf.update(book.id, { condition: chosen }))) return false;
    }
    return this.trades.offer(reader.id, book.id, note);
  }
}
