import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  RESPONSE_INIT,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import {
  LucideArrowLeftRight,
  LucideBookPlus,
  LucideCheck,
  LucideHeart,
  LucidePencil,
} from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { type Book, Books } from '../../core/books/books';
import { conditionLabel } from '../../core/books/condition-labels';
import { genreLabel } from '../../core/books/genres';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { NavHistory } from '../../core/layout/nav-history';
import { AppSettled } from '../../core/data/settled';
import { DEFAULT_DESCRIPTION, Seo } from '../../core/seo/seo';
import { type MyEntry, Shelf, type ShelfChange, type ShelfStatus } from '../../core/books/shelf';
import { type MyReview, Reviews } from '../../core/reviews/reviews';
import { type OpenRequests, type TradeRole, Trades, pairKey } from '../../core/social/trades';
import { RoomLight } from '../../core/theme/room-light';
import { AskTrade } from '../../shared/ui/ask-trade';
import { Avatar } from '../../shared/ui/avatar';
import { BookObject } from '../../shared/ui/book';
import { BookFlight } from '../../shared/ui/book-flight';
import { bookColors, buttonColors } from '../../shared/ui/book-colors';
import { BookGallery } from '../../shared/ui/book-gallery';
import { LoadMore } from '../../shared/ui/load-more';
import { Lost } from '../../shared/ui/lost';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';
import { mediumCover } from '../../shared/ui/book-cover';
import { openConditionDialog } from '../../shared/ui/condition-dialog';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { OfferTrade } from '../../shared/ui/offer-trade';
import { Person } from '../../shared/ui/person';
import { RatingInput } from '../../shared/ui/rating-input';
import { ReviewQuote } from '../../shared/ui/review-quote';
import { Shines } from '../../shared/ui/shines';
import { Stars } from '../../shared/ui/stars';
import { Toasts } from '../../shared/ui/toast';
import type { ReviewDialogData, ReviewDialogResult } from './review-dialog';

type Tab = 'reviews' | 'owners' | 'wishers';

const PAGE = 20;
const SIMILAR = 10;
/** How long the big book celebrates that it arrived in the library. */
const ARRIVED_MS = 1000;

/**
 * One book, in the light of its cover: what it is, how readers rate it, what they wrote, who
 * owns it and who wants it (an owner may offer them their copy), similar books, the signed-in
 * reader's own copy (add as owned or wished, mark as read, offer for trade, remove) and their
 * own rating and review (stars save at once; the text is written in a dialog).
 */
@Component({
  selector: 'app-book-page',
  imports: [
    Lost,
    RouterLink,
    DecimalPipe,
    NgTemplateOutlet,
    AskTrade,
    Avatar,
    BookGallery,
    BookObject,
    ConditionTag,
    LoadMore,
    LucideArrowLeftRight,
    LucideBookPlus,
    LucideCheck,
    LucideHeart,
    LucidePencil,
    OfferTrade,
    Person,
    RatingInput,
    ReviewQuote,
    Shines,
    Stars,
    Skeleton,
    TabList,
  ],
  templateUrl: './book-page.html',
  styleUrl: './book-page.css',
  host: { class: 'block', '[style]': 'colours()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookPage {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly books = inject(Books);
  private readonly shelf = inject(Shelf);
  private readonly reviews = inject(Reviews);
  private readonly trades = inject(Trades);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly history = inject(NavHistory);
  private readonly flight = inject(BookFlight);
  private readonly destroyRef = inject(DestroyRef);

  /** The in-app page the reader came from, with its tab and filters (none after a direct visit). */
  protected readonly back = computed(() => {
    const from = this.history.from();
    return from ? { title: from.title, link: this.router.parseUrl(from.url) } : null;
  });
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  protected readonly auth = inject(Auth);

  /** Route parameter. */
  readonly slug = input.required<string>();

  protected readonly tab = signal<Tab>('reviews');
  protected readonly busy = signal(false);
  protected readonly genreLabel = genreLabel;
  protected readonly addOwnedLabel = $localize`:@@book.addToLibrary:Dodaj u biblioteku`;
  protected readonly addWishLabel = $localize`:@@book.addWish:Želim je`;
  protected readonly myRatingLabel = $localize`:@@book.myRating:Tvoja ocena`;
  /** True while star ratings are being saved (several arrow presses save only the last). */
  protected readonly rating = signal(false);
  private wantedRating: number | null = null;

  private readonly loaded = resource({
    params: () => ({ slug: this.slug() }),
    loader: async ({ params }) => {
      const page = await this.books.page(params.slug);
      if (!page) {
        if (this.response) this.response.status = 404;
        return null;
      }
      return page;
    },
  });

  /**
   * Book and reader as one string key: the reader's own copy and review load again only
   * when it changes, so refreshing the page data after an action does not reload them.
   */
  private readonly mineKey = computed(() => {
    const bookId = this.page()?.book.id;
    return bookId ? `${bookId}|${this.auth.user()?.id ?? ''}` : undefined;
  });

  private readonly mine = resource({
    params: () => this.mineKey(),
    loader: ({ params }) => this.shelf.entry(params.split('|')[0]),
  });

  private readonly myReview = resource({
    params: () => this.mineKey(),
    loader: ({ params }) => this.reviews.mine(params.split('|')[0]),
  });

  /** The reader's open requests and offers about this book (pending). */
  private readonly openOf = resource({
    params: () => (this.auth.user() ? this.mineKey() : undefined),
    loader: ({ params }) => this.trades.open(params.split('|')[0]),
  });
  protected readonly open = linkedSignal<OpenRequests>(() =>
    this.openOf.hasValue() ? this.openOf.value() : { asked: new Map(), offered: new Map() },
  );

  protected readonly page = computed(() => this.loaded.value() ?? null);
  /** The book, or, until it has loaded, what the list it was clicked in knew about it. */
  protected readonly shown = computed(
    () => this.page()?.book ?? this.flight.coming(this.slug()) ?? null,
  );
  protected readonly notFound = computed(
    () => this.loaded.hasValue() && this.loaded.value() === null,
  );
  protected readonly entry = linkedSignal<MyEntry | null>(() => this.mine.value() ?? null);
  protected readonly review = linkedSignal<MyReview | null>(() => this.myReview.value() ?? null);

  private readonly bookId = computed(() => this.page()?.book.id);

  /** Written reviews, newest first; the reader's own is shown above them (ownReview). */
  protected readonly reviewList = pagedResource({
    params: () => this.bookId(),
    pageSize: PAGE,
    load: (bookId, page) => this.books.writtenReviews(bookId, page),
  });

  protected readonly owners = pagedResource({
    params: () => this.bookId(),
    pageSize: PAGE,
    load: (bookId, page) => this.books.owners(bookId, page),
  });

  protected readonly wishers = pagedResource({
    params: () => this.bookId(),
    pageSize: PAGE,
    load: (bookId, page) => this.books.wishers(bookId, page),
  });

  /** Whether the signed-in reader owns this book, so they may offer it to readers who want it. */
  protected readonly canOffer = computed(() => this.entry()?.status === 'owned');

  /** The signed-in reader's written review as they see it now (also right after editing). */
  protected readonly ownReview = computed(() => {
    const review = this.review();
    const profile = this.auth.profile();
    if (!review?.body || !profile) return null;
    return { ...review, body: review.body, reader: profile };
  });

  /** The reader, once it is known that they have not written about the book: "Šta ti misliš?" */
  protected readonly invited = computed(() =>
    this.myReview.hasValue() && !this.review()?.body ? this.auth.profile() : null,
  );

  /** Others who offer the book for trade: one by name, several as a number. */
  protected readonly offering = computed(() => {
    const own = this.entry()?.available_for_trade ? 1 : 0;
    const count = (this.page()?.stats.for_trade_count ?? 0) - own;
    if (count < 1) return null;
    const reader = this.owners
      .items()
      .find((owner) => owner.available_for_trade && !this.isMine(owner.reader.id))?.reader;
    const name = reader?.display_name.split(' ')[0] || reader?.username || null;
    return { count, name: count === 1 ? name : null };
  });

  private readonly similarOf = resource({
    params: () => this.bookId(),
    loader: ({ params: id }) => this.books.similar(id, SIMILAR),
  });
  protected readonly similarBooks = computed(() => this.similarOf.value() ?? []);
  protected readonly similar = computed(() => this.similarBooks().map((book) => ({ book })));
  protected readonly similarShelf = shelfLookup(() => this.similarBooks().map((book) => book.id));

  /** The cover, enlarged and blurred behind the header. */
  protected readonly backdrop = computed(() => {
    const url = this.shown()?.cover_url;
    return url ? mediumCover(url) : null;
  });
  /** The book's colours for the page and for its main button, in a light and a dark theme. */
  protected readonly colours = computed(() => {
    const book = this.shown();
    if (!book) return null;
    const { c1, c2 } = bookColors(book);
    const { light, dark } = buttonColors(book);
    return {
      '--c1': c1,
      '--c2': c2,
      '--fill-light': light?.fill ?? null,
      '--ink-light': light?.ink ?? null,
      '--fill-dark': dark?.fill ?? null,
      '--ink-dark': dark?.ink ?? null,
    };
  });
  /** True for a moment after the book was put in the library: it hops and lights up. */
  protected readonly arrived = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly document = inject(DOCUMENT);

  protected readonly loginLink = computed(() => ({ next: `/books/${this.slug()}` }));

  constructor() {
    const seo = inject(Seo);
    const room = inject(RoomLight);
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.timer);
      room.page(null);
    });
    effect(() => {
      const book = this.shown();
      room.page(book ? bookColors(book).c2 : null);
    });
    effect(() => {
      const book = this.page()?.book;
      if (book) {
        const authors = book.authors.join(', ');
        seo.set({
          title: `${book.title} · BuildBookz`,
          description: $localize`:@@meta.book:${book.title}:title: (${authors}:authors:) na BuildBookz-u: ko je ima, kako je čitaoci ocenjuju i šta pišu o njoj.`,
          image: book.cover_url,
          type: 'book',
        });
      } else if (this.notFound()) {
        seo.set({
          title: $localize`:@@title.notFound:Stranica nije pronađena · BuildBookz`,
          description: DEFAULT_DESCRIPTION,
          noindex: true,
        });
      }
    });
  }

  protected isMine(readerId: string): boolean {
    return readerId === this.auth.user()?.id;
  }

  /** Who started the open request with this owner (the reader would receive the book). */
  protected askedOf(book: Book, ownerId: string): TradeRole | null {
    return this.open().asked.get(pairKey(ownerId, book.id)) ?? null;
  }

  /** The reader just asked this owner for the book. */
  protected markAsked(book: Book, ownerId: string): void {
    this.open.update(({ asked, offered }) => ({
      asked: new Map(asked).set(pairKey(ownerId, book.id), 'requester'),
      offered,
    }));
  }

  /** From "Ana je nudi za razmenu" to the owners, with the keyboard focus on their tab. */
  protected showOwners(): void {
    this.tab.set('owners');
    const tab = this.document.getElementById('tab-owners');
    tab?.focus({ preventScroll: true });
    const still = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tab?.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  }

  /** Who started the open request with this reader (the reader would give the book). */
  protected offeredOf(book: Book, readerId: string): TradeRole | null {
    return this.open().offered.get(pairKey(readerId, book.id)) ?? null;
  }

  /** The reader just offered their copy to this reader (and may have said what it is like). */
  protected markOffered(book: Book, readerId: string): void {
    this.open.update(({ asked, offered }) => ({
      asked,
      offered: new Map(offered).set(pairKey(readerId, book.id), 'owner'),
    }));
    this.mine.reload();
  }

  /**
   * A star was chosen: shown at once, saved in the background. While a save runs, further
   * choices only update the wanted value; the loop then saves the newest one.
   */
  protected async rate(book: Book, rating: number | null): Promise<void> {
    if (rating === null) return;
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
    let saved = this.review();
    this.review.set({ rating, body: saved?.body ?? null });
    this.wantedRating = rating;
    if (this.rating()) return;

    this.rating.set(true);
    try {
      while (saved?.rating !== this.wantedRating) {
        const result = await this.reviews
          .save(book.id, { rating: this.wantedRating })
          .catch(() => null);
        if (!result) {
          this.review.set(saved);
          this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
          return;
        }
        saved = result;
      }
      this.review.set(saved);
      this.loaded.reload();
      this.toasts.show($localize`:@@review.ratingSaved:Ocena je sačuvana.`);
    } finally {
      this.rating.set(false);
    }
  }

  /** Opens the review dialog (guests go to sign-in first). */
  protected async writeReview(book: Book): Promise<void> {
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
    // loaded only now: most visits never write a review
    const { ReviewDialog } = await import('./review-dialog');
    if (this.destroyRef.destroyed || this.dialog.openDialogs.length) return;
    const data: ReviewDialogData = {
      book: { id: book.id, title: book.title },
      review: this.review(),
    };
    const ref = this.dialog.open<ReviewDialogResult, ReviewDialogData>(ReviewDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'review-title',
      // with a rating the text comes next; without one, the chosen (or first) star
      autoFocus: data.review ? '#review-body' : 'bb-rating-input [tabindex="0"]',
    });
    ref.closed.subscribe((result) => {
      if (result === undefined) return;
      this.review.set(result);
      this.loaded.reload();
      this.reviewList.reload();
    });
  }

  /**
   * Removes the reader's rating after a confirmation. A rating with a written review goes
   * with its text (one row), and the confirmation says so.
   */
  protected removeRating(book: Book): void {
    const withText = !!this.review()?.body;
    const data: ConfirmData = withText
      ? {
          title: $localize`:@@review.remove.title:Obrisati ocenu i recenziju?`,
          message: $localize`:@@review.remove.message:Tvoja ocena i tekst za „${book.title}:title:“ biće obrisani.`,
          confirm: $localize`:@@review.remove.confirm:Obriši`,
        }
      : {
          title: $localize`:@@book.removeRating.title:Ukloniti ocenu?`,
          message: $localize`:@@book.removeRating.message:Tvoja ocena za „${book.title}:title:“ biće obrisana.`,
          confirm: $localize`:@@book.remove.confirm:Ukloni`,
        };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe((yes) => {
      if (yes) void this.deleteRating(book, withText);
    });
  }

  private async deleteRating(book: Book, withText: boolean): Promise<void> {
    if (this.rating()) return;
    this.rating.set(true);
    try {
      if (!(await this.reviews.remove(book.id).catch(() => false))) {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
        return;
      }
      this.review.set(null);
      this.loaded.reload();
      this.reviewList.reload();
      this.toasts.show(
        withText
          ? $localize`:@@review.removed:Ocena i recenzija su obrisane.`
          : $localize`:@@book.toast.ratingRemoved:Ocena je uklonjena.`,
      );
    } finally {
      this.rating.set(false);
    }
  }

  protected meta(book: Book): string {
    const pages = book.pages ? $localize`:@@book.pages:${book.pages}:count: str.` : null;
    const isbn = book.isbn13 ? `ISBN ${book.isbn13}` : null;
    return [book.published_year, book.publisher, pages, isbn].filter(Boolean).join(', ');
  }

  protected async add(book: Book, status: ShelfStatus): Promise<void> {
    await this.run(async () => {
      const entry = await this.shelf.add(book.id, status);
      if (!entry) return false;
      this.entry.set(entry);
      if (status === 'owned') this.celebrate();
      this.toasts.show(
        status === 'owned'
          ? $localize`:@@book.toast.owned:„${book.title}:title:“ je na tvojoj polici`
          : $localize`:@@book.toast.wished:Dodato na listu želja`,
      );
      return true;
    });
  }

  private celebrate(): void {
    clearTimeout(this.timer);
    this.arrived.set(true);
    this.timer = setTimeout(() => this.arrived.set(false), ARRIVED_MS);
  }

  protected async change(book: Book, change: ShelfChange, message: string): Promise<void> {
    await this.run(async () => {
      const entry = await this.shelf.update(book.id, change);
      if (!entry) return false;
      this.entry.set(entry);
      this.toasts.show(message);
      return true;
    });
  }

  protected toggleRead(book: Book, entry: MyEntry): Promise<void> {
    return this.change(
      book,
      { read: !entry.read },
      entry.read
        ? $localize`:@@book.toast.unread:Označeno kao nepročitano`
        : $localize`:@@book.toast.read:Označeno kao pročitano`,
    );
  }

  /**
   * Offers the reader's copy for trade, which needs its condition; a copy that is offered
   * already gets another condition or is taken back.
   */
  protected offerForTrade(book: Book, entry: MyEntry): void {
    openConditionDialog(this.dialog, {
      book,
      condition: entry.condition,
      offered: entry.available_for_trade,
    }).subscribe((changed) => {
      if (changed) this.copyChanged(changed);
    });
  }

  protected copyChanged(entry: MyEntry): void {
    this.entry.set(entry);
    this.loaded.reload();
    this.owners.reload();
  }

  /** The button of a copy that is offered: "Nudiš je za razmenu: Čitana". */
  protected offeredText(entry: MyEntry): string {
    return entry.condition
      ? $localize`:@@book.tradeIs:Nudiš je za razmenu: ${conditionLabel(entry.condition)}:condition:`
      : $localize`:@@book.tradeIsUnsaid:Nudiš je za razmenu, navedi stanje`;
  }

  protected own(book: Book): Promise<void> {
    return this.change(
      book,
      { status: 'owned' },
      $localize`:@@book.toast.owned:„${book.title}:title:“ je na tvojoj polici`,
    );
  }

  protected remove(book: Book): void {
    const data: ConfirmData = {
      title: $localize`:@@book.remove.title:Ukloniti knjigu sa police?`,
      message: $localize`:@@book.remove.message:„${book.title}:title:“ više neće biti u tvojoj biblioteci. Tvoja recenzija ostaje.`,
      confirm: $localize`:@@book.remove.confirm:Ukloni`,
    };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe((yes) => {
      if (!yes) return;
      void this.run(async () => {
        if (!(await this.shelf.remove(book.id))) return false;
        this.entry.set(null);
        this.toasts.show($localize`:@@book.toast.removed:Uklonjeno sa police`);
        return true;
      });
    });
  }

  /** One shelf action at a time; refreshes the counts and owners afterwards. */
  private async run(action: () => Promise<boolean>): Promise<void> {
    if (this.busy()) return;
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
    this.busy.set(true);
    try {
      const ok = await action().catch(() => false);
      if (ok) {
        this.loaded.reload();
        this.owners.reload();
        this.wishers.reload();
      } else this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
    } finally {
      this.busy.set(false);
    }
  }
}
