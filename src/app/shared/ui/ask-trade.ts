import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { LucideArrowLeftRight } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import type { TradeRole } from '../../core/social/trades';
import type { CoverBook } from './book-cover';
import { openTradeDialog } from './open-trade-dialog';

/** The owner of a book offered for trade. */
export interface TradeOwner {
  id: string;
  username: string | null;
  display_name: string;
}

/**
 * "Zatraži razmenu" for one book and its owner. An open request between the two about the book
 * shows as a link to it instead. A guest is sent to sign-in and back.
 */
@Component({
  selector: 'bb-ask-trade',
  imports: [RouterLink, LucideArrowLeftRight],
  template: `
    @switch (asked()) {
      @case ('requester') {
        <a
          class="bb-btn bb-btn-sm bb-btn-done"
          routerLink="/trades/mine"
          [queryParams]="{ tab: 'sent' }"
          i18n="@@book.tradeAsked"
          >Zahtev poslat</a
        >
      }
      @case ('owner') {
        <a
          class="bb-btn bb-btn-sm bb-btn-done"
          routerLink="/trades/mine"
          [queryParams]="{ tab: 'received' }"
          i18n="@@book.tradeOffered"
          >Nudi ti je</a
        >
      }
      @default {
        <button type="button" class="bb-btn bb-btn-sm" [attr.aria-label]="label()" (click)="ask()">
          <svg lucideArrowLeftRight class="size-4" aria-hidden="true"></svg>
          <span i18n="@@book.askTrade">Zatraži razmenu</span>
        </button>
      }
    }
  `,
  host: { class: 'inline-block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AskTrade {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly book = input.required<CoverBook>();
  readonly owner = input.required<TradeOwner>();
  /** Who started the open request with this owner about the book; null when there is none. */
  readonly asked = input<TradeRole | null>(null);
  /** Where a guest comes back to after signing in, when it is not this very address. */
  readonly back = input<string | null>(null);
  /** The reader asked just now. */
  readonly sent = output<void>();

  private readonly name = computed(() => this.owner().display_name || this.owner().username || '');
  /** A page has several of these buttons: the book and its owner tell them apart. */
  protected readonly label = computed(
    () =>
      $localize`:@@book.askTradeFor:Zatraži razmenu: ${this.book().title}:title:, ${this.name()}:name:`,
  );

  protected async ask(): Promise<void> {
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], {
        queryParams: { next: this.back() ?? this.router.url },
      });
      return;
    }
    const sent = await openTradeDialog(this.dialog, this.destroyRef, {
      mode: 'ask',
      book: this.book(),
      reader: { id: this.owner().id, name: this.name() },
    });
    if (sent) this.sent.emit();
  }
}
