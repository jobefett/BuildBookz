import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { Books, type TradeListing } from '../../core/books/books';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { TICKET_ICON } from '../../core/layout/icons';
import { onReturn } from '../../core/layout/kept-pages';
import { Badges } from '../../core/social/badges';
import { type OpenRequests, Trades as TradesService, pairKey } from '../../core/social/trades';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead } from '../../shared/ui/page-head';
import { Skeleton } from '../../shared/ui/skeleton';
import { type BoardAction, TradeBoard } from './trade-board';

const PAGE = 20;
const WALL = 24;

/** The list from `?tab=`: the offers unless the wishes are asked for. */
export function tradesTab(tab: string | undefined): TradeListing {
  return tab === 'wanted' ? 'wanted' : 'offers';
}

/**
 * "Sve razmene": every book offered for trade and every wish of all readers (public, also for
 * guests; with a genre filter). A reader asks for an offered book or offers their own copy to a
 * reader who wants it; their own requests and offers are on "Moje razmene".
 */
@Component({
  selector: 'app-trades',
  imports: [GenreFilter, LoadMore, LucideDynamicIcon, PageHead, RouterLink, Skeleton, TradeBoard],
  templateUrl: './trades.html',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Trades {
  private readonly trades = inject(TradesService);
  private readonly books = inject(Books);
  private readonly badges = inject(Badges);
  protected readonly auth = inject(Auth);

  /** `?tab=` and `?genre=` from the address. */
  readonly tab = input<string | undefined>();
  readonly genre = input<string | undefined>();

  private readonly me = computed(() => this.auth.user()?.id);
  protected readonly listing = computed(() => tradesTab(this.tab()));

  protected readonly ticket = TICKET_ICON;
  protected readonly offersLabel = $localize`:@@trades.offersLabel:Knjige ponuđene za razmenu`;
  protected readonly wantedLabel = $localize`:@@trades.wantedLabel:Knjige koje čitaoci traže`;

  private readonly countsOf = resource({
    params: () => ({ me: this.me() ?? null }),
    loader: ({ params }) => this.books.listedCounts(params.me),
  });
  /** How many books each list has, in all and per genre. */
  protected readonly counts = computed(() =>
    this.countsOf.hasValue() ? this.countsOf.value() : null,
  );
  /** The genres of the open list; one genre alone is nothing to choose from. */
  protected readonly genres = computed(() => {
    const genres = this.counts()?.[this.listing()].genres ?? [];
    return genres.length > 1 ? genres : [];
  });
  /** A genre the open list does not have counts as none. */
  protected readonly activeGenre = computed(
    () => this.genres().find((item) => item.genre === this.genre())?.genre ?? null,
  );

  /** "Nude se" / "Traže se": everyone's trade books or wishes, the reader's own left out. */
  protected readonly listed = pagedResource({
    params: () => {
      const known = !this.genre() || !!this.counts() || this.countsOf.status() === 'error';
      return known
        ? { kind: this.listing(), genre: this.activeGenre(), me: this.me() ?? null }
        : undefined;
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

  /** What waits for the reader on "Moje razmene", as in the menu. */
  protected readonly waiting = this.badges.tradeRequests;

  /** The reader's open requests and offers, for "Zahtev poslat" / "Ponuda poslata". */
  private readonly openOf = resource({
    params: () => this.me(),
    loader: () => this.trades.open(),
  });
  protected readonly open = linkedSignal<OpenRequests>(() =>
    this.openOf.hasValue() ? this.openOf.value() : { asked: new Map(), offered: new Map() },
  );

  constructor() {
    onReturn(() => {
      this.countsOf.reload();
      this.openOf.reload();
    });
    // another tab loads its list again, so the counts on the tabs must come again with it:
    // a book offered or wished for meanwhile is in the list and must be in its count too
    let shown: TradeListing | undefined;
    effect(() => {
      const tab = this.listing();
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
    this.badges.refresh();
  }

  /** The reader just offered their copy to a reader on the board. */
  protected offered({ book, reader }: BoardAction): void {
    this.open.update(({ asked, offered }) => ({
      asked,
      offered: new Map(offered).set(pairKey(reader.id, book.id), 'owner'),
    }));
    this.badges.refresh();
  }
}
