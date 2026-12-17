import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { type BookReader, type ListedBook, Books, type TradeListing } from '../../core/books/books';
import { Shelf } from '../../core/books/shelf';
import { pagedResource } from '../../core/data/paged';
import { Badges } from '../../core/social/badges';
import {
  type OpenRequests,
  type TradeCard,
  type TradeDirection,
  type TradeStatus,
  Trades as TradesService,
  pairKey,
} from '../../core/social/trades';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';
import { openTradeDialog } from '../../shared/ui/trade-dialog';

const PAGE = 20;

export type TradesTab = TradeListing | TradeDirection;

/** The tab from `?tab=`: guests only get the public lists; signed-in readers start on "received". */
export function tradesTab(tab: string | undefined, signedIn: boolean): TradesTab {
  if (tab === 'offers' || tab === 'wanted') return tab;
  if (tab === 'received' || tab === 'sent') return tab;
  return signedIn ? 'received' : 'offers';
}

/** What confirming a trade changes on the signed-in reader's own shelf. */
export function shelfChange(card: TradeCard): { gives: string | null; gets: string | null } {
  const offered = card.offered?.title ?? null;
  return card.role === 'owner'
    ? { gives: card.book.title, gets: offered }
    : { gives: offered, gets: card.book.title };
}

/**
 * "Trades": every book offered for trade and every wish (public, also for guests), the
 * requests and offers other readers sent the reader (Accept / Decline) and those the reader
 * sent (Cancel). Once a request is accepted both sides see the other's trade contact, and each
 * confirms "the trade is done", which moves the books on their own shelf.
 */
@Component({
  selector: 'app-trades',
  imports: [RouterLink, DatePipe, Avatar, BookCover, LoadMore, Skeleton],
  templateUrl: './trades.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Trades {
  private readonly trades = inject(TradesService);
  private readonly books = inject(Books);
  private readonly shelf = inject(Shelf);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();
  protected readonly current = computed(() => tradesTab(this.tab(), this.auth.signedIn()));
  /** Received and sent requests belong to a signed-in reader. */
  protected readonly needsSignIn = computed(
    () => !this.auth.signedIn() && (this.tab() === 'received' || this.tab() === 'sent'),
  );

  protected readonly busy = signal<string | null>(null);
  protected readonly offersLabel = $localize`:@@trades.offersLabel:Knjige ponuđene za razmenu`;
  protected readonly wantedLabel = $localize`:@@trades.wantedLabel:Knjige koje čitaoci traže`;

  /** "Nude se" / "Traže se": everyone's trade books or wishes, the reader's own left out. */
  protected readonly listed = pagedResource({
    params: () => {
      const tab = this.current();
      return tab === 'offers' || tab === 'wanted'
        ? { kind: tab, me: this.auth.user()?.id ?? null }
        : undefined;
    },
    pageSize: PAGE,
    load: ({ kind, me }, page) => this.books.listed(kind, me, page),
  });

  protected readonly list = pagedResource({
    params: () => {
      const tab = this.current();
      return this.auth.user() && (tab === 'received' || tab === 'sent') ? tab : undefined;
    },
    pageSize: PAGE,
    load: (direction, page) => this.trades.list(direction, page),
  });

  /** The reader's open requests and offers, for "Zahtev poslat" / "Ponuda poslata". */
  private readonly openOf = resource({
    params: () => this.auth.user()?.id,
    loader: () => this.trades.open(),
  });
  protected readonly open = linkedSignal<OpenRequests>(() =>
    this.openOf.hasValue() ? this.openOf.value() : { asked: new Map(), offered: new Map() },
  );

  /** Which of the wished-for books the reader owns (only those can be offered). */
  private readonly ownedOf = resource({
    params: () => {
      if (!this.auth.user() || this.current() !== 'wanted') return undefined;
      const ids = [...new Set(this.listed.items().map((item) => item.book.id))].sort();
      return ids.length ? ids.join(',') : undefined;
    },
    loader: ({ params }) => this.shelf.ownedAmong(params.split(',')),
  });
  protected readonly owned = computed(() =>
    this.ownedOf.hasValue() ? this.ownedOf.value() : new Set<string>(),
  );

  /** The reader's own contact: without one, accepted partners have no way to reach them. */
  private readonly myContact = resource({
    params: () => this.auth.user()?.id,
    loader: () => this.trades.contact(),
  });
  protected readonly contactMissing = computed(
    () =>
      this.myContact.hasValue() &&
      !this.myContact.value() &&
      (this.current() === 'received' || this.current() === 'sent'),
  );

  protected name(person: { display_name: string; username: string | null }): string {
    return person.display_name || person.username || '';
  }

  protected askedOf(item: ListedBook, reader: BookReader): string | undefined {
    return this.open().asked.get(pairKey(reader.id, item.book.id));
  }

  protected offeredOf(item: ListedBook, reader: BookReader): string | undefined {
    return this.open().offered.get(pairKey(reader.id, item.book.id));
  }

  /** Asks the owner of a listed trade book (guests go to sign-in first). */
  protected async ask(item: ListedBook, reader: BookReader): Promise<void> {
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: { next: '/trades?tab=offers' } });
      return;
    }
    openTradeDialog(this.dialog, {
      mode: 'ask',
      book: { id: item.book.id, title: item.book.title },
      reader: { id: reader.id, name: this.name(reader) },
    }).subscribe((sent) => {
      if (!sent) return;
      this.open.update(({ asked, offered }) => ({
        asked: new Map(asked).set(pairKey(reader.id, item.book.id), 'requester'),
        offered,
      }));
    });
  }

  /** Offers the reader's own copy to a reader who wishes for the book. */
  protected offer(item: ListedBook, reader: BookReader): void {
    openTradeDialog(this.dialog, {
      mode: 'offer',
      book: { id: item.book.id, title: item.book.title },
      reader: { id: reader.id, name: this.name(reader) },
    }).subscribe((sent) => {
      if (!sent) return;
      this.open.update(({ asked, offered }) => ({
        asked,
        offered: new Map(offered).set(pairKey(reader.id, item.book.id), 'owner'),
      }));
    });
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
      $localize`:@@trades.toast.declined:Zahtev odbijen`,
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

  /** Confirms the trade is done, after saying exactly what changes on the reader's own shelf. */
  protected complete(card: TradeCard): void {
    const { gives, gets } = shelfChange(card);
    const note = $localize`:@@trades.done.onlyYours:Ovo menja samo tvoju policu.`;
    const change =
      gives && gets
        ? $localize`:@@trades.done.both:Sa tvoje police odlazi „${gives}:gives:“, a na nju dolazi „${gets}:gets:“.`
        : gives
          ? $localize`:@@trades.done.gives:Sa tvoje police odlazi „${gives}:gives:“.`
          : $localize`:@@trades.done.gets:Na tvoju policu dolazi „${gets}:gets:“.`;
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
        this.list.reload();
        this.openOf.reload();
        this.badges.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(null);
    }
  }
}
