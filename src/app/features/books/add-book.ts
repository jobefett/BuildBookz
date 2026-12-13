import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  PLATFORM_ID,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { LucideSearch } from '@lucide/angular';

import { Books, LOOKUP_PAGE_SIZE, type LookupHit } from '../../core/books/books';
import { pagedResource } from '../../core/data/paged';
import { injectLang } from '../../core/i18n/locale';
import { BookCover } from '../../shared/ui/book-cover';
import { InputValue } from '../../shared/forms/input-value';
import { BookRow } from '../../shared/ui/book-row';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 450;
const CATALOGUE_PAGE = 8;

/**
 * "Add a book": search our catalogue and Open Library / Google Books by title, author or
 * ISBN. Choosing an outside hit stores it in the catalogue (lookup-book) and opens it.
 */
@Component({
  selector: 'app-add-book',
  imports: [RouterLink, LucideSearch, BookCover, BookRow, InputValue, LoadMore, Skeleton],
  templateUrl: './add-book.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AddBook {
  private readonly books = inject(Books);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly lang = injectLang();
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** `?q=` from the address, so going back returns to the same results. */
  readonly q = input<string | undefined>();

  protected readonly text = signal('');
  /** The query being searched (debounced, trimmed). */
  protected readonly term = signal('');
  protected readonly importing = signal<string | null>(null);

  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly catalogue = pagedResource({
    params: () => this.searchable(),
    pageSize: CATALOGUE_PAGE,
    load: (term, page) => this.books.searchCatalogue(term, page),
  });

  /** Outside sources only from the browser: the server page does not wait for them. */
  protected readonly outside = pagedResource({
    params: () => (this.browser ? this.searchable() : undefined),
    pageSize: LOOKUP_PAGE_SIZE,
    load: async (term, page) => {
      const result = await this.books.lookup(term, this.lang, page.offset / page.limit + 1);
      if (!result.ok) throw new Error(result.code);
      return { rows: result.value.results, hasMore: result.value.hasMore, total: null };
    },
  });

  /** Outside hits that are not already listed from our catalogue (each one once). */
  protected readonly hits = computed<LookupHit[]>(() => {
    const local = new Set(this.catalogue.items().map((b) => b.slug));
    const seen = new Set<string>();
    return this.outside.items().filter((hit) => {
      const key = `${hit.source}:${hit.id}`;
      if (seen.has(key) || (hit.slug && local.has(hit.slug))) return false;
      seen.add(key);
      return true;
    });
  });
  /** The first page of outside results failed (later pages offer to try again). */
  protected readonly outsideFailed = computed(() => this.outside.failed() && !this.outside.ready());
  protected readonly searching = computed(() => this.catalogue.loading() || this.outside.loading());
  protected readonly nothingFound = computed(
    () =>
      !!this.searchable() &&
      !this.searching() &&
      this.outside.ready() &&
      !this.catalogue.items().length &&
      !this.hits().length,
  );

  constructor() {
    // the address is the source of truth when it changes (first load, back/forward)
    effect(() => {
      const q = (this.q() ?? '').trim();
      untracked(() => {
        if (q !== this.term()) {
          this.text.set(q);
          this.term.set(q);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected searchable(): string | undefined {
    const term = this.term();
    return term.length >= MIN_QUERY ? term : undefined;
  }

  protected onInput(value: string): void {
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.commit(), DEBOUNCE_MS);
  }

  protected commit(): void {
    clearTimeout(this.timer);
    const term = this.text().trim();
    if (term === this.term()) return;
    this.term.set(term);
    void this.router.navigate([], {
      queryParams: { q: term || null },
      replaceUrl: true,
    });
  }

  protected coverOf(hit: LookupHit) {
    return {
      id: `${hit.source}:${hit.id}`,
      title: hit.title,
      authors: hit.authors,
      cover_url: hit.cover_url,
    };
  }

  protected details(hit: LookupHit): string {
    return [hit.authors.join(', '), hit.year, hit.publisher].filter(Boolean).join(' · ');
  }

  protected async choose(hit: LookupHit): Promise<void> {
    if (this.importing()) return;
    if (hit.slug) {
      await this.router.navigate(['/books', hit.slug]);
      return;
    }
    this.importing.set(hit.id);
    try {
      const result = await this.books.import(hit);
      if (result.ok) {
        await this.router.navigate(['/books', result.value]);
      } else {
        this.toasts.show(
          result.code === 'unavailable'
            ? $localize`:@@addBook.error.unavailable:Izvor knjiga trenutno ne odgovara. Pokušaj kasnije.`
            : $localize`:@@addBook.error.failed:Knjigu nije moguće dodati. Pokušaj ponovo.`,
        );
      }
    } finally {
      this.importing.set(null);
    }
  }
}
