import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucidePlus, LucideShuffle } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { type BookCard, Books, CATALOGUE_SORTS, type CatalogueSort } from '../../core/books/books';
import { isGenreId } from '../../core/books/genre-ids';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { onReturn } from '../../core/layout/kept-pages';
import { Stats } from '../../core/stats/stats';
import { Look } from '../../core/theme/look';
import { BookList } from '../../shared/ui/book-list';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead, firstShown } from '../../shared/ui/page-head';
import { Skeleton } from '../../shared/ui/skeleton';
import { ViewSwitch } from '../../shared/ui/view-switch';

const PAGE = 48;
/** "Iznenadi me": the light stops on this many books before the chosen one. */
const HOPS = 7;
const HOP_MS = 110;
const STOP_MS = 420;

/** The catalogue: every book readers keep, with the genre filter, an order and three views. */
@Component({
  selector: 'app-catalogue',
  imports: [
    RouterLink,
    LucidePlus,
    LucideShuffle,
    BookList,
    GenreFilter,
    LoadMore,
    PageHead,
    Skeleton,
    ViewSwitch,
  ],
  templateUrl: './catalogue.html',
  styleUrl: './catalogue.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Catalogue {
  private readonly books = inject(Books);
  private readonly look = inject(Look);
  private readonly stats = inject(Stats);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  protected readonly auth = inject(Auth);

  /** `?genre=` and `?sort=` from the address. */
  readonly genre = input<string | undefined>();
  readonly sort = input<string | undefined>();

  protected readonly activeGenre = computed(() => {
    const genre = this.genre();
    return genre && isGenreId(genre) ? genre : null;
  });
  protected readonly activeSort = computed<CatalogueSort>(
    () => CATALOGUE_SORTS.find((sort) => sort === this.sort()) ?? 'owners',
  );
  protected readonly sorts: { id: CatalogueSort; label: string }[] = [
    { id: 'owners', label: $localize`:@@catalogue.sort.owners:Najviše na policama` },
    { id: 'rating', label: $localize`:@@catalogue.sort.rating:Najbolje ocenjene` },
    { id: 'new', label: $localize`:@@catalogue.sort.new:Najnovije dodate` },
    { id: 'title', label: $localize`:@@catalogue.sort.title:Po naslovu` },
  ];

  protected readonly genres = resource({ loader: () => this.books.genres() });
  private readonly totals = resource({ loader: () => this.stats.totals() });
  protected readonly total = computed(() => this.totals.value()?.book_count ?? 0);

  /** The number of books in the chosen genre, or in the whole catalogue. */
  protected readonly shownCount = computed(() => {
    const genre = this.activeGenre();
    if (!genre) return this.total();
    return this.genres.value()?.find((g) => g.genre === genre)?.book_count ?? 0;
  });

  /** Starts over when the genre or order changes; the last list stays on screen meanwhile. */
  protected readonly list = pagedResource({
    params: () => ({ genre: this.activeGenre(), sort: this.activeSort() }),
    pageSize: PAGE,
    load: ({ genre, sort }, page) => this.books.catalogue(genre, page, sort),
  });
  protected readonly items = computed(() => this.list.items().map((book) => ({ book })));
  protected readonly wall = firstShown(() => this.list.items());

  /** The reader's shelf status of each listed book, for "U biblioteku" / "Želim". */
  protected readonly shelf = shelfLookup(() => this.list.items().map((b) => b.id));

  /** "Iznenadi me" at work: the book the light is on. */
  protected readonly lit = signal<string | null>(null);
  protected readonly choosing = signal(false);
  private left = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.left = true));
    onReturn(() => {
      this.genres.reload();
      this.totals.reload();
    });
  }

  protected setSort(sort: CatalogueSort): void {
    void this.router.navigate([], {
      queryParams: { sort: sort === 'owners' ? null : sort },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /**
   * "Surprise me": opens a random book of the list, one the reader does not own when there is
   * one. A light runs over the books on screen first and stops on the chosen one.
   */
  protected async surprise(): Promise<void> {
    if (this.choosing()) return;
    this.choosing.set(true);
    try {
      const book = await this.randomBook();
      if (!book) return;
      await this.runLight(book);
      if (!this.left) await this.router.navigate(['/books', book.slug]);
    } finally {
      this.choosing.set(false);
      this.lit.set(null);
    }
  }

  private async randomBook(): Promise<BookCard | null> {
    const loaded = this.list.items();
    const fresh = loaded.filter((book) => this.shelf.of(book.id) !== 'owned');
    // the whole list counts, also the pages that are not loaded yet
    const index = Math.floor(Math.random() * Math.max(this.shownCount(), loaded.length));
    if (index >= loaded.length) {
      const page = { offset: index, limit: 1 };
      const { rows } = await this.books.catalogue(this.activeGenre(), page, this.activeSort());
      if (rows.length) return rows[0];
    }
    return pickOne(fresh.length ? fresh : loaded);
  }

  private async runLight(book: BookCard): Promise<void> {
    const window = this.document.defaultView;
    if (!window || !this.look.moves()) return;
    const places = [...this.document.querySelectorAll<HTMLElement>('[data-book]')];
    const target = places.find((place) => place.dataset['book'] === book.id);
    if (!target) return;
    const onScreen = places.filter((place) => {
      const { top, bottom } = place.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    });
    target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    for (let i = 0; i < HOPS && !this.left; i++) {
      this.lit.set(pickOne(onScreen)?.dataset['book'] ?? null);
      await wait(HOP_MS);
    }
    this.lit.set(book.id);
    await wait(STOP_MS);
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function pickOne<T>(list: readonly T[]): T | null {
  return list[Math.floor(Math.random() * list.length)] ?? null;
}
