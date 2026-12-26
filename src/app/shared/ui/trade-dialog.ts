import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';

import type { Condition } from '../../core/books/conditions';
import { Shelf } from '../../core/books/shelf';
import { waitOf } from '../../core/data/too-many';
import { tooManyText } from '../../core/data/too-many-text';
import { type OwnBook, Trades } from '../../core/social/trades';
import { TRADE_NOTE_MAX, tradeRequestSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from '../forms/zod-validator';
import type { CoverBook } from './book-cover';
import { type BookGroup, BookPick } from './book-pick';
import { type Choice, ChoiceCards } from './choice-cards';
import { ConditionPicker } from './condition-picker';
import { DialogBook } from './dialog-book';
import { Skeleton } from './skeleton';
import { Toasts } from './toast';

export interface TradeDialogData {
  /**
   * ask: ask the owner for their trade book; offer: offer your own copy to a reader who wants
   * it; answer: choose the book you give for an owner's offer that left the choice to you.
   */
  mode: 'ask' | 'offer' | 'answer';
  book: CoverBook;
  /** The owner (ask, answer) or the reader who wants the book (offer). */
  reader: { id: string; name: string };
  /** offer: what the reader's own copy is like; the dialog asks when they never said it. */
  condition?: Condition | null;
  /** answer: the offer being answered. */
  trade?: string;
}

/** What goes back for the book: one book, or nothing (a gift). */
type Return = 'book' | 'gift';

/**
 * Ask an owner for a book they offer for trade, offering one of the reader's own books (any
 * they own, its condition known) or asking for a gift; offer one's own copy to a reader who
 * wishes for it as a gift or for one of their trade books, saying what it is like; or answer an
 * owner's offer with a book of one's own. Closes with true once it is stored.
 */
@Component({
  selector: 'bb-trade-dialog',
  imports: [
    ReactiveFormsModule,
    LucideX,
    BookPick,
    ChoiceCards,
    ConditionPicker,
    DialogBook,
    Skeleton,
  ],
  template: `
    <div class="relative">
      <bb-dialog-book class="pr-8" [book]="data.book">
        <h2 id="trade-title">
          @switch (data.mode) {
            @case ('ask') {
              <ng-container i18n="@@trade.title">Zatraži razmenu</ng-container>
            }
            @case ('offer') {
              <ng-container i18n="@@trade.offer.title">Ponudi razmenu</ng-container>
            }
            @default {
              <ng-container i18n="@@trade.answer.title">Odgovori na ponudu</ng-container>
            }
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
        @switch (data.mode) {
          @case ('ask') {
            <ng-container i18n="@@trade.lead"
              >Tražiš „{{ data.book.title }}“ od {{ data.reader.name }}. Kad prihvati, videćete
              kontakt jedno drugog.</ng-container
            >
          }
          @case ('offer') {
            <ng-container i18n="@@trade.offer.lead"
              >{{ data.reader.name }} želi „{{ data.book.title }}“. Ponudi svoj primerak; kad
              prihvati, videćete kontakt jedno drugog.</ng-container
            >
          }
          @default {
            <ng-container i18n="@@trade.answer.lead"
              >{{ data.reader.name }} ti nudi „{{ data.book.title }}“ i pita šta daješ zauzvrat.
              Izaberi jednu svoju knjigu, a druga strana onda potvrđuje razmenu ili je
              odbija.</ng-container
            >
          }
        }
      </p>

      @if (books.hasValue() || books.error()) {
        <form [formGroup]="form" (ngSubmit)="send()" novalidate>
          @if (data.mode !== 'answer') {
            <bb-choice-cards
              class="mt-5"
              name="return"
              [legend]="data.mode === 'ask' ? askLegend : offerLegend"
              [options]="returns()"
              [(value)]="back"
              [error]="backError()"
            />
          }
          @if (picks()) {
            @if (groups().length) {
              <bb-book-pick
                class="mt-5"
                [legend]="pickLegend"
                [groups]="groups()"
                [(value)]="chosen"
                [error]="bookError()"
              />
            } @else {
              <p class="mt-5 text-muted" i18n="@@trade.noOwnBooks">
                U tvojoj biblioteci još nema nijedne knjige.
              </p>
              @if (bookError(); as message) {
                <p class="bb-error mt-2" role="alert">{{ message }}</p>
              }
            }
            @if (chosenBook(); as book) {
              @if (!book.condition) {
                <bb-condition-picker
                  class="mt-5"
                  [legend]="conditionOf(book.title)"
                  [(value)]="chosenCondition"
                  [missing]="chosenMissing()"
                />
              }
            }
          }
          @if (data.mode === 'offer' && !data.condition) {
            <bb-condition-picker
              class="mt-5"
              [legend]="ownCopyLegend"
              [(value)]="condition"
              [missing]="missing()"
            />
          }
          @if (data.mode !== 'answer') {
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
          }

          @if (failed()) {
            <p class="bb-notice" data-tone="error" role="alert">
              @if (tooMany(); as message) {
                {{ message }}
              } @else {
                @switch (data.mode) {
                  @case ('ask') {
                    <ng-container i18n="@@trade.error"
                      >Zahtev nije poslat. Možda je knjiga u međuvremenu sklonjena iz razmene ili je
                      zahtev već poslat. Probaj ponovo za koji trenutak.</ng-container
                    >
                  }
                  @case ('offer') {
                    <ng-container i18n="@@trade.offer.error"
                      >Ponuda nije poslata. Možda je knjiga u međuvremenu sklonjena sa liste želja
                      ili je ponuda već poslata. Probaj ponovo za koji trenutak.</ng-container
                    >
                  }
                  @default {
                    <ng-container i18n="@@trade.answer.error"
                      >Odgovor nije poslat. Možda je ponuda u međuvremenu povučena. Probaj ponovo za
                      koji trenutak.</ng-container
                    >
                  }
                }
              }
            </p>
          }

          <div class="mt-5 flex flex-wrap gap-2.5">
            <button type="submit" class="bb-btn bb-btn-primary" [disabled]="busy()">
              @switch (data.mode) {
                @case ('ask') {
                  <ng-container i18n="@@trade.send">Pošalji zahtev</ng-container>
                }
                @case ('offer') {
                  <ng-container i18n="@@trade.offer.send">Pošalji ponudu</ng-container>
                }
                @default {
                  <ng-container i18n="@@trade.answer.send">Pošalji odgovor</ng-container>
                }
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
      } @else {
        <bb-skeleton class="mt-5" kind="text" [rows]="3" />
      }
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
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly errorOf = errorOf;
  protected readonly max = TRADE_NOTE_MAX;
  protected readonly about = [this.data.book.title, ...this.data.book.authors].join(', ');
  private readonly name = this.data.reader.name;

  protected readonly askLegend = $localize`:@@trade.ask.legend:Šta nudiš zauzvrat?`;
  protected readonly offerLegend = $localize`:@@trade.offer.legend:Šta tražiš zauzvrat?`;
  protected readonly ownCopyLegend = $localize`:@@trade.offer.condition:U kakvom je stanju tvoj primerak?`;
  protected readonly pickLegend =
    this.data.mode === 'ask'
      ? $localize`:@@trade.ask.pick:Šta nudiš:`
      : this.data.mode === 'offer'
        ? $localize`:@@trade.offer.pick:Koju knjigu tražiš zauzvrat:`
        : $localize`:@@trade.answer.pick:Šta daješ zauzvrat:`;

  /** The reader's own books (ask, answer) or the other reader's trade books (offer). */
  protected readonly books = resource({
    loader: async () => {
      const { mode, book, reader } = this.data;
      const books =
        mode === 'offer' ? await this.trades.tradeBooksOf(reader.id) : await this.trades.myBooks();
      return books.filter((each) => each.id !== book.id);
    },
  });
  private readonly list = computed(() => (this.books.hasValue() ? this.books.value() : []));
  /** The other reader offers at least one book for trade, so the owner may ask for one. */
  private readonly theyOffer = computed(() => this.data.mode === 'offer' && !!this.list().length);

  /** What goes back: an owner's offer asks for a book unless they choose a gift. */
  protected readonly back = signal<Return | null>(this.data.mode === 'offer' ? 'book' : null);
  protected readonly chosen = signal<string | null>(null);
  protected readonly chosenCondition = signal<Condition | null>(null);
  protected readonly condition = signal<Condition | null>(this.data.condition ?? null);

  protected readonly returns = computed((): Choice<Return>[] => {
    const name = this.name;
    if (this.data.mode === 'ask') {
      return [
        {
          value: 'book',
          label: $localize`:@@trade.ask.book:Jednu svoju knjigu`,
          hint: $localize`:@@trade.ask.book.hint:Bilo koju koju imaš; one označene za razmenu su prve.`,
        },
        {
          value: 'gift',
          label: $localize`:@@trade.ask.gift:Molim kao poklon`,
          hint: $localize`:@@trade.ask.gift.hint:Ne nudiš ništa. ${name}:name: vidi da je to molba za poklon.`,
        },
      ];
    }
    const gift: Choice<Return> = {
      value: 'gift',
      label: $localize`:@@trade.offer.gift:Poklanjam`,
      hint: $localize`:@@trade.offer.gift.hint:Ne tražiš ništa. ${name}:name: prihvata ili odbija.`,
    };
    return this.theyOffer()
      ? [
          {
            value: 'book',
            label: $localize`:@@trade.offer.theirs:Jednu knjigu koju ${name}:name: nudi za razmenu`,
            hint: $localize`:@@trade.offer.theirs.hint:Izabereš je ispod. ${name}:name: prihvata ili odbija.`,
          },
          gift,
        ]
      : [
          {
            value: 'book',
            label: $localize`:@@trade.offer.choose:Knjigu zauzvrat`,
            hint: $localize`:@@trade.offer.choose.hint:${name}:name: sada ne nudi nijednu knjigu za razmenu, pa bira jednu svoju kad odgovori. Ti onda potvrđuješ razmenu.`,
          },
          gift,
        ];
  });

  /** Whether the dialog shows a list of books to choose from. */
  protected readonly picks = computed(() => {
    if (this.data.mode === 'answer') return true;
    if (this.back() !== 'book') return false;
    return this.data.mode === 'ask' || this.theyOffer();
  });

  /** The reader's own books: those offered for trade first; the other reader's in one list. */
  protected readonly groups = computed((): BookGroup[] => {
    const books = this.list();
    if (this.data.mode === 'offer') return books.length ? [{ label: '', books }] : [];
    const forTrade = books.filter((book) => book.forTrade);
    const others = books.filter((book) => !book.forTrade);
    return [
      { label: $localize`:@@trade.pick.forTrade:Za razmenu`, books: forTrade },
      { label: $localize`:@@trade.pick.others:Ostale tvoje knjige`, books: others },
    ].filter((group) => group.books.length);
  });

  protected readonly chosenBook = computed<OwnBook | null>(() =>
    this.picks() ? (this.list().find((book) => book.id === this.chosen()) ?? null) : null,
  );

  protected readonly backError = signal<string | null>(null);
  protected readonly bookError = signal<string | null>(null);
  protected readonly chosenMissing = signal(false);
  protected readonly missing = signal(false);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);
  /** Why it failed, when the reader sent too many requests. */
  protected readonly tooMany = signal<string | null>(null);

  protected readonly form = inject(NonNullableFormBuilder).group({
    note: ['', zodValidator(tradeRequestSchema.shape.note)],
  });

  constructor() {
    // the form comes once the books are known; its first choice then takes the focus
    let focused = false;
    afterRenderEffect(() => {
      if (focused || !(this.books.hasValue() || this.books.error())) return;
      focused = true;
      this.host.nativeElement.querySelector<HTMLElement>('form input, form textarea')?.focus();
    });
  }

  protected conditionOf(title: string): string {
    return $localize`:@@trade.pick.condition:U kakvom je stanju „${title}:title:“?`;
  }

  protected async send(): Promise<void> {
    this.form.markAllAsTouched();
    const { mode } = this.data;
    const back = this.back();
    const chosen = this.chosenBook();
    this.backError.set(
      mode === 'ask' && !back
        ? $localize`:@@trade.ask.missing:Izaberi knjigu koju nudiš zauzvrat, ili „Molim kao poklon“.`
        : null,
    );
    this.bookError.set(
      !this.picks() || chosen
        ? null
        : mode === 'offer'
          ? $localize`:@@trade.offer.missing:Izaberi knjigu koju tražiš zauzvrat, ili „Poklanjam“.`
          : mode === 'ask'
            ? $localize`:@@trade.ask.missingBook:Izaberi knjigu koju nudiš zauzvrat.`
            : $localize`:@@trade.answer.missing:Izaberi knjigu koju daješ zauzvrat.`,
    );
    const unsaid = mode !== 'offer' && !!chosen && !chosen.condition;
    this.chosenMissing.set(unsaid && !this.chosenCondition());
    this.missing.set(mode === 'offer' && !this.condition());
    const parsed = tradeRequestSchema.safeParse(this.form.getRawValue());
    const incomplete =
      this.backError() || this.bookError() || this.chosenMissing() || this.missing();
    if (!parsed.success || incomplete || this.busy()) return;

    this.busy.set(true);
    this.failed.set(false);
    this.tooMany.set(null);
    const ok = await this.store(chosen, parsed.data.note).catch((error: unknown) => {
      const wait = waitOf(error);
      if (wait !== null) this.tooMany.set(tooManyText(wait));
      return false;
    });
    this.busy.set(false);
    if (!ok) {
      this.failed.set(true);
      return;
    }
    this.toasts.show(
      mode === 'ask'
        ? $localize`:@@trade.sent:Zahtev za razmenu je poslat.`
        : mode === 'offer'
          ? $localize`:@@trade.offer.sent:Ponuda je poslata.`
          : $localize`:@@trade.answer.sent:Odgovor je poslat. Druga strana sada potvrđuje razmenu.`,
    );
    this.ref.close(true);
  }

  /** Conditions are stored first (the database refuses a copy without one), then the trade. */
  private async store(chosen: OwnBook | null, note: string): Promise<boolean> {
    const { mode, book, reader, condition, trade } = this.data;
    if (mode !== 'offer' && chosen && !chosen.condition) {
      if (!(await this.shelf.update(chosen.id, { condition: this.chosenCondition() }))) {
        return false;
      }
    }
    if (mode === 'ask') {
      return this.trades.request({
        ownerId: reader.id,
        bookId: book.id,
        offeredBookId: chosen?.id ?? null,
        gift: this.back() === 'gift',
        note,
      });
    }
    if (mode === 'answer') {
      return !!trade && !!chosen && this.trades.answer(trade, chosen.id);
    }
    const own = this.condition();
    if (own !== (condition ?? null)) {
      if (!(await this.shelf.update(book.id, { condition: own }))) return false;
    }
    return this.trades.offer(reader.id, book.id, {
      gift: this.back() === 'gift',
      offeredBookId: chosen?.id ?? null,
      note,
    });
  }
}
