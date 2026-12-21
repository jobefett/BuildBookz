import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { LucideDynamicIcon } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { Books } from '../../core/books/books';
import { pagedResource } from '../../core/data/paged';
import { onReturn } from '../../core/layout/kept-pages';
import { Badges } from '../../core/social/badges';
import {
  type TradeCard,
  type TradeDirection,
  type TradeStatus,
  Trades as TradesService,
} from '../../core/social/trades';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { LoadMore } from '../../shared/ui/load-more';
import { openTradeDialog } from '../../shared/ui/open-trade-dialog';
import { PageHead } from '../../shared/ui/page-head';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';
import { ARROW_RIGHT_ICON } from './trade-icons';
import { TradeTicket, sidesOf } from './trade-ticket';

const PAGE = 20;
const WALL = 24;

/** The tab from `?tab=`: the received requests unless the sent ones are asked for. */
export function myTradesTab(tab: string | undefined): TradeDirection {
  return tab === 'sent' ? 'sent' : 'received';
}

/**
 * "Moje razmene": the requests and offers other readers sent the reader (accept, decline, or
 * answer an offer with a book of their own) and those the reader sent (withdraw, or confirm the
 * book chosen in answer to their offer), each a swap ticket. Once a trade is accepted both see
 * the other's contact, and each confirms that it was done, which moves the books on their own
 * shelf, or says that it did not happen.
 */
@Component({
  selector: 'app-my-trades',
  imports: [
    ConditionTag,
    LoadMore,
    LucideDynamicIcon,
    PageHead,
    RouterLink,
    Shines,
    Skeleton,
    TradeTicket,
  ],
  templateUrl: './my-trades.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyTrades {
  private readonly trades = inject(TradesService);
  private readonly books = inject(Books);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly auth = inject(Auth);

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();

  private readonly me = computed(() => this.auth.user()?.id);
  protected readonly current = computed(() => myTradesTab(this.tab()));
  protected readonly arrow = ARROW_RIGHT_ICON;
  protected readonly busy = signal<string | null>(null);

  private readonly wallOf = resource({
    params: () => ({ me: this.me() ?? null }),
    loader: ({ params }) => this.books.offeredCovers(params.me, WALL),
  });
  protected readonly wall = computed(() => (this.wallOf.hasValue() ? this.wallOf.value() : []));

  protected readonly list = pagedResource({
    params: () => (this.me() ? this.current() : undefined),
    pageSize: PAGE,
    load: (direction, page) => this.trades.list(direction, page),
  });
  /** Every book on the tickets, for the light of the room. */
  protected readonly swapped = computed(() =>
    this.list.items().flatMap(({ book, offered }) => (offered ? [book, offered] : [book])),
  );

  /** Requests and offers that wait for the reader's answer, as in the menu. */
  protected readonly waitingReceived = this.badges.tradesReceived;
  /** Books other readers chose in answer to the reader's offers, waiting for confirmation. */
  protected readonly waitingSent = this.badges.tradesSent;
  private readonly sentOf = resource({
    params: () => this.me(),
    loader: () => this.trades.sentCount(),
  });
  protected readonly sentCount = computed(() =>
    this.sentOf.hasValue() ? this.sentOf.value() : null,
  );

  /** The reader's own contact: without one, accepted partners have no way to reach them. */
  private readonly myContact = resource({
    params: () => this.me(),
    loader: () => this.trades.contact(),
  });
  protected readonly contactMissing = computed(
    () => this.myContact.hasValue() && !this.myContact.value(),
  );

  /** The reader's offers from before conditions existed: others cannot see what they are like. */
  private readonly unsaidOf = resource({
    params: () => this.me(),
    loader: () => this.trades.withoutCondition(),
  });
  protected readonly unsaid = computed(() =>
    this.unsaidOf.hasValue() ? this.unsaidOf.value() : [],
  );

  constructor() {
    onReturn(() => {
      for (const each of [this.sentOf, this.myContact, this.unsaidOf]) each.reload();
    });
  }

  /** The reader said what one of their own copies is like, or took it out of the trade. */
  protected copyChanged(): void {
    this.unsaidOf.reload();
    this.list.reload();
  }

  protected accept(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.respond(card.id, 'accepted'),
      $localize`:@@trades.toast.accepted:Razmena prihvaćena. Sada vidite kontakt jedno drugog.`,
    );
  }

  protected decline(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.respond(card.id, 'declined'),
      card.answered && card.role === 'requester'
        ? $localize`:@@trades.toast.gaveUp:Odgovor je povučen, a razmena zatvorena.`
        : $localize`:@@trades.toast.declined:Zahtev odbijen`,
    );
  }

  protected cancel(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.cancel(card.id),
      card.initiator === 'owner'
        ? $localize`:@@trades.toast.offerCancelled:Ponuda povučena`
        : $localize`:@@trades.toast.cancelled:Zahtev povučen`,
    );
  }

  /** The reader chooses the book they give for an owner's offer that left the choice to them. */
  protected async answer(card: TradeCard): Promise<void> {
    const answered = await openTradeDialog(this.dialog, this.destroyRef, {
      mode: 'answer',
      book: card.book,
      reader: { id: card.other.id, name: card.other.display_name || card.other.username },
      trade: card.id,
    });
    if (answered) {
      // the dialog may have stored the condition of the book given
      this.unsaidOf.reload();
      this.refresh();
    }
  }

  /** "Razmena nije obavljena": the reader says why, and the trade ends for both. */
  protected async fail(card: TradeCard): Promise<void> {
    const { TradeFailedDialog } = await import('./trade-failed-dialog');
    if (this.destroyRef.destroyed || this.dialog.openDialogs.length) return;
    const sides = sidesOf(card);
    const ref = this.dialog.open<boolean>(TradeFailedDialog, {
      data: {
        trade: card.id,
        book: sides.gets ?? card.book,
        other: card.other.display_name || card.other.username,
        otherDone: card.otherDone,
      },
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'failed-title',
      autoFocus: '#reason-condition',
    });
    ref.closed.subscribe((ended) => {
      if (!ended) return;
      this.toasts.show(
        $localize`:@@trades.toast.failed:Razmena je označena kao neobavljena. Druga strana vidi razlog.`,
      );
      this.refresh();
    });
  }

  /** Confirms the trade is done, after saying exactly what changes on the reader's own shelf. */
  protected complete(card: TradeCard): void {
    const sides = sidesOf(card);
    const gives = sides.gives?.title;
    const gets = sides.gets?.title;
    const note = $localize`:@@trades.done.onlyYours:Ovo menja samo tvoju policu.`;
    const change =
      gives && gets
        ? $localize`:@@trades.done.both:Sa tvoje police odlazi „${gives}:gives:“, a na nju dolazi „${gets}:gets:“.`
        : gives
          ? $localize`:@@trades.done.gives:Sa tvoje police odlazi „${gives}:gives:“.`
          : $localize`:@@trades.done.gets:Na tvoju policu dolazi „${gets ?? ''}:gets:“.`;
    const data: ConfirmData = {
      title: $localize`:@@trades.done.title:Razmena je obavljena?`,
      message: `${change} ${note}`,
      confirm: $localize`:@@trades.done.confirm:Potvrdi`,
    };
    this.dialog
      .open<boolean>(ConfirmDialog, {
        data,
        backdropClass: 'bb-backdrop',
        panelClass: 'bb-dialog-panel',
        ariaLabelledBy: 'confirm-title',
      })
      .closed.subscribe((yes) => {
        if (!yes) return;
        let status: TradeStatus | null = null;
        void this.run(
          card,
          async () => (status = await this.trades.complete(card.id)) !== null,
          () =>
            status === 'completed'
              ? $localize`:@@trades.toast.completed:Razmena je obavljena. Tvoja polica je ažurirana.`
              : $localize`:@@trades.toast.confirmed:Potvrđeno. Tvoja polica je ažurirana.`,
        );
      });
  }

  private refresh(): void {
    this.list.reload();
    this.sentOf.reload();
    this.badges.refresh();
  }

  private async run(
    card: TradeCard,
    action: () => Promise<boolean>,
    message: string | (() => string),
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(card.id);
    try {
      if (await action().catch(() => false)) {
        this.toasts.show(typeof message === 'string' ? message : message());
        this.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(null);
    }
  }
}
