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
import { LucidePlus, LucideSearch } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { Shelf, type ShelfGroup, type ShelfSort } from '../../core/books/shelf';
import { shelfGenreFilter } from '../../core/books/shelf-genres';
import type { ShelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { AppSettled } from '../../core/data/settled';
import { onReturn } from '../../core/layout/kept-pages';
import { Readers } from '../../core/readers/readers';
import { PageHead, firstShown } from '../../shared/ui/page-head';
import { InputValue } from '../../shared/forms/input-value';
import { BookReviews } from '../../shared/ui/book-reviews';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { ShelfBooks } from '../../shared/ui/shelf-books';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';
import { ViewSwitch } from '../../shared/ui/view-switch';

type Tab = ShelfGroup | 'reviews';

const PAGE = 30;
const FILTER_DEBOUNCE_MS = 300;

/**
 * "My library": the signed-in reader's shelf with tabs, the three views, a text and a genre
 * filter and sorting, page by page, and the reviews they wrote.
 */
@Component({
  selector: 'app-library',
  imports: [
    RouterLink,
    LucidePlus,
    LucideSearch,
    BookReviews,
    GenreFilter,
    InputValue,
    PageHead,
    ShelfBooks,
    Skeleton,
    TabList,
    ViewSwitch,
  ],
  templateUrl: './library.html',
  styleUrl: './library.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Library {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly shelf = inject(Shelf);
  private readonly readers = inject(Readers);
  protected readonly auth = inject(Auth);

  /** `?genre=` from the address. */
  readonly genre = input<string | undefined>();

  protected readonly tab = signal<Tab>('owned');
  protected readonly sort = signal<ShelfSort>('added');
  /** What is typed in the filter field; `filter` follows it after a short pause. */
  protected readonly filterText = signal('');
  private readonly filter = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'owned', label: $localize`:@@library.tab.owned:Polica` },
    { id: 'read', label: $localize`:@@library.tab.read:Pročitano` },
    { id: 'trade', label: $localize`:@@library.tab.trade:Za razmenu` },
    { id: 'wish', label: $localize`:@@library.tab.wish:Lista želja` },
    { id: 'reviews', label: $localize`:@@library.tab.reviews:Recenzije` },
  ];
  protected readonly sorts: { id: ShelfSort; label: string }[] = [
    { id: 'added', label: $localize`:@@library.sort.added:Poslednje dodate` },
    { id: 'title', label: $localize`:@@library.sort.title:Po naslovu` },
    { id: 'author', label: $localize`:@@library.sort.author:Po piscu` },
    { id: 'rating', label: $localize`:@@library.sort.rating:Po mojoj oceni` },
  ];
  protected readonly tabLabel = computed(
    () => this.tabs.find((tab) => tab.id === this.tab())?.label ?? '',
  );

  private readonly userId = computed(() => this.auth.user()?.id);
  private readonly group = computed<ShelfGroup>(() => {
    const tab = this.tab();
    return tab === 'reviews' ? 'owned' : tab;
  });

  private readonly countsResource = resource({
    params: () => this.userId(),
    loader: ({ params }) => this.readers.counts(params),
  });
  /** Counts per tab (the whole shelf, not only what the filter shows). */
  protected readonly counts = computed<Record<Tab, number>>(() => {
    const counts = this.countsResource.hasValue() ? this.countsResource.value() : null;
    return {
      owned: counts?.owned_count ?? 0,
      read: counts?.read_count ?? 0,
      trade: counts?.trade_count ?? 0,
      wish: counts?.wishlist_count ?? 0,
      reviews: counts?.review_count ?? 0,
    };
  });

  protected readonly genres = shelfGenreFilter({
    reader: this.userId,
    group: this.group,
    total: () =>
      this.countsResource.isLoading() && !this.countsResource.hasValue()
        ? undefined
        : this.counts()[this.group()],
    chosen: this.genre,
  });

  protected readonly list = pagedResource({
    params: () => {
      const user = this.userId();
      return user && this.genres.ready()
        ? {
            user,
            group: this.group(),
            sort: this.sort(),
            filter: this.filter().trim(),
            genre: this.genres.active(),
          }
        : undefined;
    },
    pageSize: PAGE,
    load: ({ user, ...query }, page) => this.shelf.entries(user, query, page),
  });
  protected readonly wall = firstShown(() => this.list.items().map((entry) => entry.book));
  protected readonly reviews = pagedResource({
    params: () => (this.tab() === 'reviews' ? this.userId() : undefined),
    pageSize: PAGE,
    load: (user, page) => this.readers.reviews(user, page),
  });

  /** On the wishlist a book that has arrived moves to the library with one click. */
  protected readonly wishes: ShelfLookup = {
    of: (bookId) =>
      this.list.items().some((entry) => entry.book.id === bookId) ? 'wishlist' : undefined,
    set: () => this.refresh(),
  };

  protected readonly ready = computed(() => this.countsResource.hasValue() && this.list.ready());
  protected readonly empty = computed(() => this.counts().owned + this.counts().wish === 0);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    onReturn(() => this.countsResource.reload());
  }

  /** After a change to the shelf made on this page. */
  protected refresh(): void {
    this.list.reload();
    this.countsResource.reload();
    this.genres.reload();
  }

  protected onFilter(value: string): void {
    this.filterText.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.filter.set(value), FILTER_DEBOUNCE_MS);
  }
}
