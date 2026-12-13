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
import { Stats } from '../../core/stats/stats';
import { BookRow } from '../../shared/ui/book-row';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';

type Tab = Ranking | 'genres';

const PAGE = 20;
const TABS: readonly Tab[] = ['owned', 'rated', 'wanted', 'genres'];

/**
 * Public statistics: catalogue-wide totals and, one tab at a time, the most owned, best rated
 * and most wished-for books (paged) and the genres by number of books.
 */
@Component({
  selector: 'app-stats-page',
  imports: [RouterLink, DecimalPipe, BookRow, LoadMore, Skeleton],
  templateUrl: './stats-page.html',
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

  /** All genres with books (at most 21, so no paging), each with its share of the largest. */
  private readonly genreResource = resource({
    params: () => (this.activeTab() === 'genres' ? true : undefined),
    loader: () => this.books.genres(),
  });
  protected readonly genres = computed(() => {
    const list = this.genreResource.value() ?? [];
    const top = Math.max(1, ...list.map((g) => g.book_count));
    return list.map((g) => ({ ...g, share: (g.book_count / top) * 100 }));
  });
  protected readonly genresReady = computed(() => this.genreResource.hasValue());
}
