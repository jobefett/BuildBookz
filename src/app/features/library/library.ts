import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { LucideArrowUpDown } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { Shelf, type ShelfGroup, type ShelfSort } from '../../core/books/shelf';
import { pagedResource } from '../../core/data/paged';
import { AppSettled } from '../../core/data/settled';
import { type ReaderCounts, Readers } from '../../core/readers/readers';
import { InputValue } from '../../shared/forms/input-value';
import { BookRow } from '../../shared/ui/book-row';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';

const PAGE = 30;
const FILTER_DEBOUNCE_MS = 300;

const BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/** "My library": the signed-in reader's shelf with tabs, a filter and sorting, page by page. */
@Component({
  selector: 'app-library',
  imports: [
    RouterLink,
    CdkMenu,
    CdkMenuItemRadio,
    CdkMenuTrigger,
    LucideArrowUpDown,
    BookRow,
    InputValue,
    LoadMore,
    Skeleton,
    TabList,
  ],
  templateUrl: './library.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Library {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly shelf = inject(Shelf);
  private readonly readers = inject(Readers);
  protected readonly auth = inject(Auth);

  protected readonly belowEnd = BELOW_END;
  protected readonly group = signal<ShelfGroup>('all');
  protected readonly sort = signal<ShelfSort>('added');
  /** What is typed in the filter field; `filter` follows it after a short pause. */
  protected readonly filterText = signal('');
  private readonly filter = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly groups: { id: ShelfGroup; label: string }[] = [
    { id: 'all', label: $localize`:@@library.tab.all:Sve` },
    { id: 'read', label: $localize`:@@library.tab.read:Pročitano` },
    { id: 'wish', label: $localize`:@@library.tab.wish:Želim` },
    { id: 'trade', label: $localize`:@@library.tab.trade:Za razmenu` },
  ];
  protected readonly sorts: { id: ShelfSort; label: string }[] = [
    { id: 'added', label: $localize`:@@library.sort.added:Poslednje dodate` },
    { id: 'title', label: $localize`:@@library.sort.title:Naslov A–Ž` },
    { id: 'rating', label: $localize`:@@library.sort.rating:Moja ocena` },
  ];

  private readonly countsResource = resource({
    params: () => this.auth.user()?.id,
    loader: ({ params }) => this.readers.counts(params),
  });

  protected readonly list = pagedResource({
    params: () => {
      const user = this.auth.user()?.id;
      return user
        ? { user, group: this.group(), sort: this.sort(), filter: this.filter().trim() }
        : undefined;
    },
    pageSize: PAGE,
    load: ({ user, ...query }, page) => this.shelf.entries(user, query, page),
  });

  /** Counts per tab (the whole shelf, not only what the filter shows). */
  protected readonly counts = computed<Record<ShelfGroup, number>>(() => {
    const counts: ReaderCounts | null | undefined = this.countsResource.value();
    return {
      all: counts?.book_count ?? 0,
      read: counts?.read_count ?? 0,
      wish: counts?.wishlist_count ?? 0,
      trade: counts?.trade_count ?? 0,
    };
  });
  protected readonly ready = computed(() => this.countsResource.hasValue() && this.list.ready());
  protected readonly empty = computed(() => this.counts().all === 0);

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected onFilter(value: string): void {
    this.filterText.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.filter.set(value), FILTER_DEBOUNCE_MS);
  }
}
