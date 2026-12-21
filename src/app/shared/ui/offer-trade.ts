import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { LucideArrowLeftRight } from '@lucide/angular';

import { Shelf } from '../../core/books/shelf';
import type { TradeRole } from '../../core/social/trades';
import type { CoverBook } from './book-cover';
import { openTradeDialog } from './open-trade-dialog';

/**
 * "Ponudi razmenu": the reader offers their own copy of a book to one reader who wants it. An
 * open request between the two about the book shows as a link to it instead.
 */
@Component({
  selector: 'bb-offer-trade',
  imports: [RouterLink, LucideArrowLeftRight],
  template: `
    @switch (asked()) {
      @case ('owner') {
        <a
          class="bb-btn bb-btn-sm bb-btn-done"
          routerLink="/trades/mine"
          [queryParams]="{ tab: 'sent' }"
          i18n="@@book.offerSent"
          >Ponuda poslata</a
        >
      }
      @case ('requester') {
        <a
          class="bb-btn bb-btn-sm bb-btn-done"
          routerLink="/trades/mine"
          [queryParams]="{ tab: 'received' }"
          i18n="@@book.offerAsked"
          >Traži je od tebe</a
        >
      }
      @default {
        <button
          type="button"
          class="bb-btn bb-btn-sm"
          [attr.aria-label]="label()"
          (click)="offer()"
        >
          <svg lucideArrowLeftRight class="size-4" aria-hidden="true"></svg>
          <span i18n="@@book.offerTrade">Ponudi razmenu</span>
        </button>
      }
    }
  `,
  host: { class: 'inline-block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OfferTrade {
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly shelf = inject(Shelf);

  readonly book = input.required<CoverBook>();
  /** The reader who wants the book. */
  readonly reader = input.required<{
    id: string;
    username: string | null;
    display_name: string;
  }>();
  /** Who started the open request with this reader about the book; null when there is none. */
  readonly asked = input<TradeRole | null>(null);
  /** The reader offered the book just now. */
  readonly sent = output<void>();

  private readonly name = computed(
    () => this.reader().display_name || this.reader().username || '',
  );
  /** A page has several of these buttons: the book and the reader tell them apart. */
  protected readonly label = computed(
    () =>
      $localize`:@@book.offerTradeFor:Ponudi razmenu: ${this.book().title}:title:, ${this.name()}:name:`,
  );

  protected async offer(): Promise<void> {
    // an offer needs the condition of the copy, and the dialog asks only when it is not known
    const entry = await this.shelf.entry(this.book().id).catch(() => null);
    const sent = await openTradeDialog(this.dialog, this.destroyRef, {
      mode: 'offer',
      book: this.book(),
      reader: { id: this.reader().id, name: this.name() },
      condition: entry?.condition ?? null,
    });
    if (sent) this.sent.emit();
  }
}
