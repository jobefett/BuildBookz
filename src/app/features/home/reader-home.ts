import {
  ChangeDetectionStrategy,
  Component,
  PLATFORM_ID,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { Books } from '../../core/books/books';
import { Shelf } from '../../core/books/shelf';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { offerGuide } from '../../core/guide/offer-guide';
import { AppSettled } from '../../core/data/settled';
import { onReturn } from '../../core/layout/kept-pages';
import { Readers } from '../../core/readers/readers';
import { Badges } from '../../core/social/badges';
import { Feed } from '../../core/social/feed';
import { Trades, type WishedOffer } from '../../core/social/trades';
import { AskTrade } from '../../shared/ui/ask-trade';
import { Avatar } from '../../shared/ui/avatar';
import { BookObject } from '../../shared/ui/book';
import { bookColors } from '../../shared/ui/book-colors';
import { BookGallery } from '../../shared/ui/book-gallery';
import { BookNote } from '../../shared/ui/book-list';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead } from '../../shared/ui/page-head';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Stars } from '../../shared/ui/stars';
import { DaysAgo } from '../../shared/pipes/days-ago';

const WALL = 24;
/** Friends with fewer books than this do not fill a wall; the catalogue does. */
const WALL_FROM_FRIENDS = 8;
const NEWS = 6;
const OFFERS = 6;
const STRIP = 10;
/** The newest book and the row of those before it. */
const RECENT = 7;

/**
 * Home for a signed-in reader: what was put on their shelf last, news from friends, wished
 * books that somebody offers for trade, and books for them. The wall behind the greeting are
 * the books of friends. A reader whose shelf is empty is offered the quick guide.
 */
@Component({
  selector: 'app-reader-home',
  imports: [
    DatePipe,
    RouterLink,
    AskTrade,
    Avatar,
    BookGallery,
    BookNote,
    BookObject,
    ConditionTag,
    DaysAgo,
    LoadMore,
    PageHead,
    Shines,
    Skeleton,
    Stars,
  ],
  templateUrl: './reader-home.html',
  styleUrl: './reader-home.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderHome {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly auth = inject(Auth);
  private readonly books = inject(Books);
  private readonly shelfOf = inject(Shelf);
  private readonly readers = inject(Readers);
  private readonly feed = inject(Feed);
  private readonly trades = inject(Trades);

  private readonly me = computed(() => this.auth.user()?.id);
  protected readonly greeting = greeting(isPlatformBrowser(inject(PLATFORM_ID)));
  protected readonly name = computed(() => {
    const profile = this.auth.profile();
    return profile?.display_name.split(' ')[0] || profile?.username || '';
  });

  /** Trade requests that wait for the reader's answer. */
  private readonly badges = inject(Badges);
  protected readonly waiting = this.badges.tradeRequests;
  /** Where the waiting trades are: answers to give first, then choices to confirm. */
  protected readonly waitingTab = computed(() =>
    this.badges.tradesReceived() || !this.badges.tradesSent() ? null : 'sent',
  );

  // the newest books on the reader's own shelf
  private readonly recentOf = resource({
    params: () => this.me(),
    loader: async ({ params: me }) => {
      const [shelf, counts] = await Promise.all([
        this.shelfOf.entries(me, { group: 'owned' }, { offset: 0, limit: RECENT }),
        this.readers.counts(me),
      ]);
      return { entries: shelf.rows, owned: counts?.owned_count ?? shelf.rows.length };
    },
  });
  protected readonly recent = computed(() => {
    const recent = this.recentOf.value();
    if (!recent) return null;
    const [latest, ...before] = recent.entries;
    return { latest, before, owned: recent.owned };
  });

  protected readonly news = pagedResource({
    params: () => this.me(),
    pageSize: NEWS,
    load: (_me, page) => this.feed.news(page),
  });

  // wished books that somebody offers; a request sent from here marks its offer at once
  private readonly offersOf = resource({
    params: () => this.me(),
    loader: () => this.trades.wishedOffers({ offset: 0, limit: OFFERS }),
  });
  private readonly askedNow = signal<ReadonlySet<string>>(new Set());
  protected readonly offers = computed(() =>
    (this.offersOf.value()?.rows ?? []).map((offer) => ({
      ...offer,
      asked: this.askedNow().has(offer.book.id) ? ('requester' as const) : offer.asked,
    })),
  );
  protected readonly offerCount = computed(() => this.offersOf.value()?.total ?? 0);

  // books for the reader, or what most readers keep until there is a taste to compare
  private readonly suggestionsOf = resource({
    params: () => this.me(),
    loader: async () => {
      const page = { offset: 0, limit: STRIP };
      const { rows } = await this.readers.recommended(page);
      if (rows.length) return rows.map((book) => ({ book, likedBy: book.recommender_count }));
      const popular = await this.books.catalogue(null, page);
      return popular.rows
        .filter(({ lead }) => lead !== false)
        .map((book) => ({ book, likedBy: 0 }));
    },
  });
  protected readonly suggestions = computed(() => this.suggestionsOf.value() ?? []);
  protected readonly personal = computed(() => !!this.suggestions()[0]?.likedBy);
  protected readonly shelf = shelfLookup(() => this.suggestions().map(({ book }) => book.id));

  private readonly wallOf = resource({
    params: () => this.me(),
    loader: async () => {
      const friends = await this.feed.friendsBooks(WALL);
      if (friends.length >= WALL_FROM_FRIENDS) return friends;
      return (await this.books.catalogue(null, { offset: 0, limit: WALL })).rows;
    },
  });
  protected readonly wall = computed(() => this.wallOf.value() ?? []);

  /** Every book on the page, for the light of the room. */
  protected readonly shown = computed(() => [
    ...(this.recentOf.value()?.entries ?? []).map((entry) => entry.book),
    ...this.news.items().map((item) => item.book),
    ...this.offers().map((offer) => offer.book),
    ...this.suggestions().map(({ book }) => book),
  ]);

  protected readonly accent = (book: Parameters<typeof bookColors>[0]) => bookColors(book).c2;

  constructor() {
    // a reader whose shelf is still empty (the first visits after sign-up) is offered the guide
    offerGuide(() => {
      const recent = this.recentOf.value();
      return recent ? recent.owned === 0 : undefined;
    });
    onReturn(() => {
      this.recentOf.reload();
      this.offersOf.reload();
      this.suggestionsOf.reload();
    });
  }

  protected asked(offer: WishedOffer): void {
    this.askedNow.update((ids) => new Set(ids).add(offer.book.id));
  }
}

/** By the reader's clock; the server only knows that most readers live in Serbia. */
function greeting(browser: boolean): string {
  const hour = browser
    ? new Date().getHours()
    : Number(
        new Intl.DateTimeFormat('en', {
          hour: 'numeric',
          hourCycle: 'h23',
          timeZone: 'Europe/Belgrade',
        }).format(new Date()),
      );
  if (hour >= 4 && hour < 11) return $localize`:@@home.greeting.morning:Dobro jutro`;
  if (hour >= 11 && hour < 18) return $localize`:@@home.greeting.day:Dobar dan`;
  return $localize`:@@home.greeting.evening:Dobro veče`;
}
