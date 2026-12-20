import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Books, MIN_RATINGS_TO_RANK, type Ranking } from '../../core/books/books';
import { genreLabel } from '../../core/books/genres';
import { pagedResource } from '../../core/data/paged';
import { AppSettled } from '../../core/data/settled';
import { onReturn } from '../../core/layout/kept-pages';
import { Stats } from '../../core/stats/stats';
import { BookObject } from '../../shared/ui/book';
import { type ColoredBook, bookColors } from '../../shared/ui/book-colors';
import type { WallBook } from '../../shared/ui/cover-wall';
import { LoadMore } from '../../shared/ui/load-more';
import { MiniShelf } from '../../shared/ui/mini-shelf';
import { PageHead, firstShown, uniqueBooks } from '../../shared/ui/page-head';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Stars } from '../../shared/ui/stars';
import { Copies, copiesPerSpine } from './copies';

type Tab = Ranking | 'genres';

const PAGE = 20;
/** Books on the longest genre shelf. */
const GENRE_SHELF = 40;
const TABS: readonly Tab[] = ['owned', 'rated', 'wanted', 'genres'];

/**
 * Public statistics, drawn with books: catalogue-wide totals and, one tab at a time, the most
 * owned, best rated and most wished-for books (paged; a spine for every copy, an outline for
 * every wish) and the genres, each a shelf as long as its number of books.
 */
@Component({
  selector: 'app-stats-page',
  imports: [
    RouterLink,
    DecimalPipe,
    BookObject,
    Copies,
    LoadMore,
    MiniShelf,
    PageHead,
    Shines,
    Skeleton,
    Stars,
  ],
  templateUrl: './stats-page.html',
  styleUrl: './stats-page.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsPage {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly books = inject(Books);
  private readonly stats = inject(Stats);
  protected readonly genreLabel = genreLabel;
  protected readonly minRatings = MIN_RATINGS_TO_RANK;

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();

  protected readonly activeTab = computed<Tab>(() => {
    const tab = this.tab();
    return TABS.find((t) => t === tab) ?? 'owned';
  });

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'owned', label: $localize`:@@stats.tab.owned:Najposedovanije` },
    { id: 'rated', label: $localize`:@@stats.tab.rated:Najbolje ocenjene` },
    { id: 'wanted', label: $localize`:@@stats.tab.wanted:Najželjenije` },
    { id: 'genres', label: $localize`:@@stats.tab.genres:Žanrovi` },
  ];

  protected readonly totals = resource({ loader: () => this.stats.totals() });

  protected readonly ranking = pagedResource({
    params: () => {
      const tab = this.activeTab();
      return tab === 'genres' ? undefined : tab;
    },
    pageSize: PAGE,
    load: (kind, page) => this.books.ranking(kind, page),
  });

  /** Copies (or wishes) one spine stands for: the first book has the most. */
  protected readonly unit = computed(() => {
    const first = this.ranking.items()[0];
    const tab = this.activeTab();
    if (!first || tab === 'rated') return 1;
    return copiesPerSpine(tab === 'wanted' ? first.wishlist_count : first.owner_count);
  });

  /** All genres with books (at most 21, so no paging), the largest first. */
  private readonly genreResource = resource({
    params: () => (this.activeTab() === 'genres' ? true : undefined),
    loader: () => this.books.genreShelves(GENRE_SHELF),
  });
  protected readonly genres = computed(() => this.genreResource.value() ?? []);
  protected readonly genresReady = computed(() => this.genreResource.hasValue());

  /** The books on the genres' shelves, for the light of the room. */
  protected readonly shelved = computed(() => uniqueBooks(this.genres().flatMap((g) => g.books)));
  /** Behind the header: what the open tab showed first. */
  protected readonly wall = firstShown<WallBook>(() =>
    this.activeTab() === 'genres' ? this.shelved() : this.ranking.items(),
  );

  constructor() {
    onReturn(() => {
      this.totals.reload();
      this.genreResource.reload();
    });
  }

  protected lightOf(book: ColoredBook): string {
    return bookColors(book).c2;
  }
}
