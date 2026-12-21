import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { Books, type TradeListing } from '../../core/books/books';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { onReturn } from '../../core/layout/kept-pages';
import { Badges } from '../../core/social/badges';
import {
  type OpenRequests,
  type TradeCard,
  type TradeDirection,
  type TradeStatus,
  Trades as TradesService,
  pairKey,
} from '../../core/social/trades';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead } from '../../shared/ui/page-head';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';
import { type BoardAction, TradeBoard } from './trade-board';
import { TradeTicket, sidesOf } from './trade-ticket';

const PAGE = 20;
const WALL = 24;

export type TradesTab = TradeListing | TradeDirection;

/** The tab from `?tab=`: guests only get the public lists; signed-in readers start on "received". */
export function tradesTab(tab: string | undefined, signedIn: boolean): TradesTab {
  if (tab === 'offers' || tab === 'wanted') return tab;
  if (tab === 'received' || tab === 'sent') return tab;
  return signedIn ? 'received' : 'offers';
}

/**
 * "Trades": every book offered for trade and every wish (public, also for guests; with a genre
 * filter), the requests and offers other readers sent the reader (Accept / Decline) and those
 * the reader sent (Cancel), each a swap ticket. Once a request is accepted both sides see the
 * other's trade contact, and each confirms "the trade is done", which moves the books on their
 * own shelf.
 */
@Component({
  selector: 'app-trades',
  imports: [
    ConditionTag,
    GenreFilter,
    LoadMore,
    PageHead,
    RouterLink,
    Shines,
    Skeleton,
    TradeBoard,
    TradeTicket,
  ],
  templateUrl: './trades.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Trades {
  private readonly trades = inject(TradesService);
  private readonly books = inject(Books);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  protected readonly auth = inject(Auth);

  /** `?tab=` and `?genre=` from the address. */
  readonly tab = input<string | undefined>();
  readonly genre = input<string | undefined>();

  private readonly me = computed(() => this.auth.user()?.id);
  protected readonly current = computed(() => tradesTab(this.tab(), this.auth.signedIn()));
  /** The global list that is open; null on the reader's own requests. */
  protected readonly listing = computed<TradeListing | null>(() => {
    const tab = this.current();
    return tab === 'offers' || tab === 'wanted' ? tab : null;
  });
  /** Received and sent requests belong to a signed-in reader. */
  protected readonly needsSignIn = computed(
    () => !this.auth.signedIn() && (this.tab() === 'received' || this.tab() === 'sent'),
  );

  protected readonly busy = signal<string | null>(null);
  protected readonly offersLabel = $localize`:@@trades.offersLabel:Knjige ponuđene za razmenu`;
  protected readonly wantedLabel = $localize`:@@trades.wantedLabel:Knjige koje čitaoci traže`;

  private readonly countsOf = resource({
    params: () => ({ me: this.me() ?? null }),
    loader: ({ params }) => this.books.listedCounts(params.me),
  });
  /** How many books each global list has, in all and per genre. */
  protected readonly counts = computed(() =>
    this.countsOf.hasValue() ? this.countsOf.value() : null,
  );
  /** The genres of the open list; one genre alone is nothing to choose from. */
  protected readonly genres = computed(() => {
    const listing = this.listing();
    const genres = listing ? (this.counts()?.[listing].genres ?? []) : [];
    return genres.length > 1 ? genres : [];
  });
  /** A genre the open list does not have counts as none. */
  protected readonly activeGenre = computed(
    () => this.genres().find((item) => item.genre === this.genre())?.genre ?? null,
  );

  /** "Nude se" / "Traže se": everyone's trade books or wishes, the reader's own left out. */
  protected readonly listed = pagedResource({
    params: () => {
      const kind = this.listing();
      const known = !this.genre() || !!this.counts() || this.countsOf.status() === 'error';
      return kind && known ? { kind, genre: this.activeGenre(), me: this.me() ?? null } : undefined;
    },
    pageSize: PAGE,
    load: ({ kind, genre, me }, page) => this.books.listed(kind, genre, me, page),
  });
  /** Which of the listed books the reader owns (and may offer) or wishes for. */
  protected readonly shelf = shelfLookup(() => this.listed.items().map((item) => item.book.id));

  private readonly wallOf = resource({
    params: () => ({ me: this.me() ?? null }),
    loader: ({ params }) => this.books.offeredCovers(params.me, WALL),
  });
  protected readonly wall = computed(() => (this.wallOf.hasValue() ? this.wallOf.value() : []));

  protected readonly list = pagedResource({
    params: () => {
      const tab = this.current();
      return this.me() && (tab === 'received' || tab === 'sent') ? tab : undefined;
    },
    pageSize: PAGE,
    load: (direction, page) => this.trades.list(direction, page),
  });
  /** Every book on the tickets, for the light of the room. */
  protected readonly swapped = computed(() =>
    this.list.items().flatMap(({ book, offered }) => (offered ? [book, offered] : [book])),
  );

  /** Requests and offers that wait for the reader's answer, as in the menu. */
  protected readonly waiting = this.badges.tradeRequests;
  private readonly sentOf = resource({
    params: () => this.me(),
    loader: () => this.trades.sentCount(),
  });
  protected readonly sentCount = computed(() =>
    this.sentOf.hasValue() ? this.sentOf.value() : null,
  );

  /** The reader's open requests and offers, for "Zahtev poslat" / "Ponuda poslata". */
  private readonly openOf = resource({
    params: () => this.me(),
    loader: () => this.trades.open(),
  });
  protected readonly open = linkedSignal<OpenRequests>(() =>
    this.openOf.hasValue() ? this.openOf.value() : { asked: new Map(), offered: new Map() },
  );

  /** The reader's own contact: without one, accepted partners have no way to reach them. */
  private readonly myContact = resource({
    params: () => this.me(),
    loader: () => this.trades.contact(),
  });
  protected readonly contactMissing = computed(
    () => this.myContact.hasValue() && !this.myContact.value() && !this.listing(),
  );

  /** The reader's offers from before conditions existed: others cannot see what they are like. */
  private readonly unsaidOf = resource({
    params: () => this.me(),
    loader: () => this.trades.withoutCondition(),
  });
  protected readonly unsaid = computed(() =>
    this.unsaidOf.hasValue() && !this.listing() ? this.unsaidOf.value() : [],
  );

  constructor() {
    onReturn(() => {
      const all = [this.countsOf, this.sentOf, this.openOf, this.myContact, this.unsaidOf];
      for (const each of all) each.reload();
    });
    // another tab loads its list again, so the counts on the tabs must come again with it:
    // a book offered or wished for meanwhile is in the list and must be in its count too
    let shown: TradesTab | undefined;
    effect(() => {
      const tab = this.current();
      if (shown !== undefined && shown !== tab) untracked(() => this.countsOf.reload());
      shown = tab;
    });
  }

  /** The reader just asked an owner on the board for a book. */
  protected asked({ book, reader }: BoardAction): void {
    this.open.update(({ asked, offered }) => ({
      asked: new Map(asked).set(pairKey(reader.id, book.id), 'requester'),
      offered,
    }));
    this.sentOf.reload();
  }

  /** The reader just offered their copy to a reader on the board. */
  protected offered({ book, reader }: BoardAction): void {
    this.open.update(({ asked, offered }) => ({
      asked,
      offered: new Map(offered).set(pairKey(reader.id, book.id), 'owner'),
    }));
    this.sentOf.reload();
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
