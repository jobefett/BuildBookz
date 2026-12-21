import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { LucideDynamicIcon, LucideLibrary, LucideX } from '@lucide/angular';

import { FAIL_REASONS, type FailReason, Trades } from '../../core/social/trades';
import { TRADE_FAIL_NOTE_MAX, tradeFailNoteSchema } from '../../core/validation/schemas';
import type { CoverBook } from '../../shared/ui/book-cover';
import { type Choice, ChoiceCards } from '../../shared/ui/choice-cards';
import { DialogBook } from '../../shared/ui/dialog-book';
import { FAIL_CHOICES } from './fail-reasons';
import { ALERT_ICON } from './trade-icons';

export interface TradeFailedData {
  trade: string;
  /** The book the reader would get, or else the one they would give. */
  book: CoverBook;
  /** The other reader's name. */
  other: string;
  /** The other side confirmed the trade already, and so changed their own shelf. */
  otherDone: boolean;
}

/**
 * "Razmena nije obavljena": the reader says why an accepted trade did not happen. It ends the
 * trade for both and only the other reader sees the reason; nothing moves back on any shelf.
 * Closes with true once it is stored.
 */
@Component({
  selector: 'app-trade-failed-dialog',
  imports: [ChoiceCards, DialogBook, LucideDynamicIcon, LucideLibrary, LucideX],
  template: `
    <div class="relative">
      <bb-dialog-book class="pr-8" [book]="data.book">
        <h2 id="failed-title" i18n="@@trades.fail.title">Razmena nije obavljena</h2>
        <p i18n="@@trades.fail.with">Sa: {{ data.other }}</p>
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
      <p class="mt-4 text-ink-2" i18n="@@trades.fail.lead">
        Razmena se završava za oboje. {{ data.other }} vidi razlog; niko drugi ga ne vidi.
      </p>

      <form (submit)="$event.preventDefault(); send()" novalidate>
        <bb-choice-cards
          class="mt-5"
          name="reason"
          [legend]="legend"
          [options]="reasons"
          [(value)]="reason"
          [error]="reasonMissing() && !reason() ? reasonError : null"
        />
        @if (reason() === 'other') {
          <label class="bb-field">
            <span i18n="@@trades.fail.note">Ukratko, šta se desilo</span>
            <textarea
              id="failed-note"
              rows="2"
              [attr.maxlength]="max"
              [value]="note()"
              (input)="note.set($any($event.target).value)"
              [attr.aria-invalid]="!!noteError()"
              aria-describedby="failed-count"
            ></textarea>
            <small id="failed-count" class="count">{{ note().length }} / {{ max }}</small>
            @if (noteError(); as message) {
              <small class="bb-error" role="alert">{{ message }}</small>
            }
          </label>
        }
        @if (data.otherDone) {
          <p class="info" data-tone="warn">
            <svg [lucideIcon]="alert" class="size-4.5" aria-hidden="true"></svg>
            <span i18n="@@trades.fail.otherDone"
              >Druga strana je već potvrdila da je razmena obavljena i time promenila svoju policu.
              {{ data.other }} dobija tvoj razlog; ništa se ne vraća samo.</span
            >
          </p>
        } @else {
          <p class="info">
            <svg lucideLibrary class="size-4.5" aria-hidden="true"></svg>
            <span i18n="@@trades.fail.shelf">Tvoja polica se ne menja.</span>
          </p>
        }

        @if (failed()) {
          <p class="bb-notice" data-tone="error" role="alert" i18n="@@trades.fail.error">
            Nije sačuvano. Možda je druga strana u međuvremenu promenila razmenu. Probaj ponovo za
            koji trenutak.
          </p>
        }

        <div class="mt-5 flex flex-wrap gap-2.5">
          <button type="submit" class="bb-btn danger" [disabled]="busy()" i18n="@@trades.fail.send">
            Označi kao neobavljenu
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
  styles: `
    .count {
      align-self: flex-end;
      justify-self: end;
      color: var(--bb-muted);
      font-size: 13px;
    }
    .info {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      margin-top: 18px;
      padding: 11px 14px;
      border-radius: var(--bb-radius);
      background: var(--bb-surface-2);
      color: var(--bb-ink-2);
      font-size: 14.5px;
      line-height: 1.5;
    }
    .info svg {
      flex: none;
      margin-top: 2px;
      color: var(--bb-muted);
    }
    .info[data-tone='warn'] {
      background: color-mix(in oklab, var(--bb-danger) 9%, transparent);
    }
    .info[data-tone='warn'] svg {
      color: var(--bb-danger);
    }
    .danger,
    .danger:hover:not(:disabled) {
      border-color: transparent;
      background: var(--bb-danger);
      color: var(--bb-surface);
    }
  `,
  host: { class: 'bb-dialog block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TradeFailedDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly data = inject<TradeFailedData>(DIALOG_DATA);
  private readonly trades = inject(Trades);

  protected readonly alert = ALERT_ICON;
  protected readonly max = TRADE_FAIL_NOTE_MAX;
  protected readonly legend = $localize`:@@trades.fail.legend:Šta se desilo?`;
  protected readonly reasonError = $localize`:@@trades.fail.missing:Izaberi razlog.`;
  protected readonly reasons: Choice<FailReason>[] = FAIL_REASONS.map((value) => ({
    value,
    ...FAIL_CHOICES[value],
  }));

  protected readonly reason = signal<FailReason | null>(null);
  protected readonly note = signal('');
  protected readonly reasonMissing = signal(false);
  private readonly tried = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected readonly noteError = computed(() => {
    if (!this.tried() || this.reason() !== 'other') return null;
    const parsed = tradeFailNoteSchema.safeParse(this.note());
    return parsed.success ? null : (parsed.error.issues[0]?.message ?? null);
  });

  protected async send(): Promise<void> {
    this.tried.set(true);
    this.reasonMissing.set(!this.reason());
    const reason = this.reason();
    if (!reason || this.noteError() || this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const note = reason === 'other' ? tradeFailNoteSchema.parse(this.note()) : null;
    const ok = await this.trades.fail(this.data.trade, reason, note).catch(() => false);
    this.busy.set(false);
    if (ok) this.ref.close(true);
    else this.failed.set(true);
  }
}
