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
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { injectLang } from '../../core/i18n/locale';
import { BookCover } from '../../shared/ui/book-cover';
import { InputValue } from '../../shared/forms/input-value';
import { BookRow } from '../../shared/ui/book-row';
import { LoadMore } from '../../shared/ui/load-more';
import { ShelfActions, type ShelfActionChange } from '../../shared/ui/shelf-actions';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 450;
const CATALOGUE_PAGE = 8;

/**
 * "Add a book": search our catalogue and Open Library / Google Books by title, author or
 * ISBN. Every result has "U biblioteku" / "Želim", so several books go on the shelf without
 * leaving the page (an outside hit is stored in the catalogue first, through lookup-book).
 * Choosing a result's title opens its book page.
 */
@Component({
  selector: 'app-add-book',
  imports: [
    RouterLink,
    LucideSearch,
    BookCover,
    BookRow,
    InputValue,
    LoadMore,
    ShelfActions,
    Skeleton,
  ],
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
  /** Outside hits stored in the catalogue on this page (by an action), by hit key. */
  private readonly stored = signal<ReadonlyMap<string, { id: string; slug: string }>>(new Map());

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
      const key = hitKey(hit);
      if (seen.has(key) || (hit.slug && local.has(hit.slug))) return false;
      seen.add(key);
      return true;
    });
  });
  /** Outside hits with the catalogue book they are (already, or stored on this page). */
  protected readonly rows = computed(() => {
    const stored = this.stored();
    return this.hits().map((hit) => {
      const key = hitKey(hit);
      const book = stored.get(key);
      return {
        hit,
        key,
        slug: hit.slug ?? book?.slug ?? null,
        book: { id: hit.book_id ?? book?.id ?? null, title: hit.title },
        /** "U biblioteku" / "Želim" on a hit not in the catalogue yet stores it first. */
        resolve: async () => (await this.store(hit))?.id ?? null,
      };
    });
  });

  protected readonly shelf = shelfLookup(() => [
    ...this.catalogue.items().map((b) => b.id),
    ...this.rows().flatMap((r) => (r.book.id ? [r.book.id] : [])),
  ]);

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

  protected async choose(row: { hit: LookupHit; slug: string | null }): Promise<void> {
    if (this.importing()) return;
    const slug = row.slug ?? (await this.store(row.hit))?.slug;
    if (slug) await this.router.navigate(['/books', slug]);
  }

  protected shelved(change: ShelfActionChange): void {
    this.shelf.set(change.bookId, change.status);
  }

  /** Stores an outside hit in the catalogue (lookup-book); null after telling the reader why not. */
  private async store(hit: LookupHit): Promise<{ id: string; slug: string } | null> {
    const key = hitKey(hit);
    const known = this.stored().get(key);
    if (known) return known;
    this.importing.set(hit.id);
    try {
      const result = await this.books.import(hit);
      if (result.ok) {
        this.stored.update((map) => new Map(map).set(key, result.value));
        return result.value;
      }
      this.toasts.show(
        result.code === 'unavailable'
          ? $localize`:@@addBook.error.unavailable:Izvor knjiga trenutno ne odgovara. Pokušaj kasnije.`
          : $localize`:@@addBook.error.failed:Knjigu nije moguće dodati. Pokušaj ponovo.`,
      );
      return null;
    } finally {
      this.importing.set(null);
    }
  }
}

const hitKey = (hit: LookupHit): string => `${hit.source}:${hit.id}`;
