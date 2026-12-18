import {
  ChangeDetectionStrategy,
  Component,
  RESPONSE_INIT,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { type Book, Books } from '../../core/books/books';
import { genreLabel } from '../../core/books/genres';
import { pagedResource } from '../../core/data/paged';
import { NavHistory } from '../../core/layout/nav-history';
import { AppSettled } from '../../core/data/settled';
import { DEFAULT_DESCRIPTION, Seo } from '../../core/seo/seo';
import { type MyEntry, Shelf, type ShelfChange, type ShelfStatus } from '../../core/books/shelf';
import { type MyReview, Reviews } from '../../core/reviews/reviews';
import { type OpenRequests, Trades, pairKey } from '../../core/social/trades';
import { Avatar } from '../../shared/ui/avatar';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';
import { BookCover } from '../../shared/ui/book-cover';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { RatingInput } from '../../shared/ui/rating-input';
import { ReaderEntry } from '../../shared/ui/reader-entry';
import { Stars } from '../../shared/ui/stars';
import { Toasts } from '../../shared/ui/toast';
import { openTradeDialog } from '../../shared/ui/trade-dialog';
import { ReviewDialog, type ReviewDialogData, type ReviewDialogResult } from './review-dialog';

type Tab = 'reviews' | 'owners' | 'wishers';

const PAGE = 20;

/**
 * One book: what it is, how readers rate it, who owns it and who wants it (an owner may offer
 * them their copy), the signed-in reader's own copy
 * (add as owned or wished, mark as read, offer for trade, remove) and their own rating and
 * review (stars save at once; the text is written in a dialog).
 */
@Component({
  selector: 'app-book-page',
  imports: [
    RouterLink,
    DatePipe,
    DecimalPipe,
    NgTemplateOutlet,
    Avatar,
    BookCover,
    LoadMore,
    RatingInput,
    ReaderEntry,
    Stars,
    Skeleton,
    TabList,
  ],
  templateUrl: './book-page.html',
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
  protected readonly addOwnedLabel = $localize`:@@book.addOwned:+ Dodaj na policu`;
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
  protected readonly loginLink = computed(() => ({ next: `/books/${this.slug()}` }));

  constructor() {
    const seo = inject(Seo);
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
  protected askedOf(book: Book, ownerId: string): string | undefined {
    return this.open().asked.get(pairKey(ownerId, book.id));
  }

  /** Who started the open request with this reader (the reader would give the book). */
  protected offeredOf(book: Book, readerId: string): string | undefined {
    return this.open().offered.get(pairKey(readerId, book.id));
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

  /** Asks an owner for this book (guests go to sign-in first). */
  protected async askForTrade(
    book: Book,
    owner: { id: string; display_name: string; username: string | null },
  ): Promise<void> {
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
    openTradeDialog(this.dialog, {
      mode: 'ask',
      book: { id: book.id, title: book.title },
      reader: { id: owner.id, name: owner.display_name || owner.username || '' },
    }).subscribe((sent) => {
      if (!sent) return;
      this.open.update(({ asked, offered }) => ({
        asked: new Map(asked).set(pairKey(owner.id, book.id), 'requester'),
        offered,
      }));
    });
  }

  /** Offers the reader's own copy to a reader who wishes for the book. */
  protected offerTo(
    book: Book,
    reader: { id: string; display_name: string; username: string | null },
  ): void {
    openTradeDialog(this.dialog, {
      mode: 'offer',
      book: { id: book.id, title: book.title },
      reader: { id: reader.id, name: reader.display_name || reader.username || '' },
    }).subscribe((sent) => {
      if (!sent) return;
      this.open.update(({ asked, offered }) => ({
        asked,
        offered: new Map(offered).set(pairKey(reader.id, book.id), 'owner'),
      }));
    });
  }

  /** Opens the review dialog (guests go to sign-in first). */
  protected async writeReview(book: Book): Promise<void> {
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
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
    return [book.published_year, book.publisher, pages, isbn].filter(Boolean).join(' · ');
  }

  protected async add(book: Book, status: ShelfStatus): Promise<void> {
    await this.run(async () => {
      const entry = await this.shelf.add(book.id, status);
      if (!entry) return false;
      this.entry.set(entry);
      this.toasts.show(
        status === 'owned'
          ? $localize`:@@book.toast.owned:„${book.title}:title:“ je na tvojoj polici`
          : $localize`:@@book.toast.wished:Dodato na listu želja`,
      );
      return true;
    });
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

  protected toggleTrade(book: Book, entry: MyEntry): Promise<void> {
    return this.change(
      book,
      { available_for_trade: !entry.available_for_trade },
      entry.available_for_trade
        ? $localize`:@@book.toast.tradeOff:Sklonjeno iz razmene`
        : $localize`:@@book.toast.tradeOn:Ponuđeno za razmenu`,
    );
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
