import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { LucideBookPlus, LucideLibrary, LucideSearch } from '@lucide/angular';

import { Books, LOOKUP_PAGE_SIZE, type LookupHit } from '../../core/books/books';
import type { ShelfStatus } from '../../core/books/shelf';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { onReturn } from '../../core/layout/kept-pages';
import { injectLang } from '../../core/i18n/locale';
import { InputValue } from '../../shared/forms/input-value';
import { BookCover } from '../../shared/ui/book-cover';
import { BookGallery } from '../../shared/ui/book-gallery';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { LoadMore } from '../../shared/ui/load-more';
import { type MiniBook, MiniShelf } from '../../shared/ui/mini-shelf';
import { ShelfActions, type ShelfActionChange } from '../../shared/ui/shelf-actions';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 450;
const CATALOGUE_PAGE = 8;
/** The newest books of the catalogue, shown before the reader searches. */
const NEWEST = 10;

const SOURCES: Record<LookupHit['source'], string> = {
  openlibrary: 'Open Library',
  googlebooks: 'Google Books',
};

/** A found book, from our catalogue or from outside. */
interface FoundRow {
  key: string;
  /** Its id once it is in our catalogue. */
  book: { id: string | null; title: string };
  slug: string | null;
  /** Author, year, publisher. */
  about: string;
  cover: Omit<MiniBook, 'slug'>;
  /** The outside record, when it is not from our catalogue. */
  hit: LookupHit | null;
  /** "U biblioteku" / "Želim" on a hit not in the catalogue yet stores it first. */
  resolve: (() => Promise<string | null>) | null;
}

/** Only gives `let-row` its type. */
@Directive({ selector: 'ng-template[bbRow]' })
export class Row {
  readonly bbRow = input.required<readonly FoundRow[]>();

  // Angular reads only the signature
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  static ngTemplateContextGuard(_row: Row, context: unknown): context is { $implicit: FoundRow } {
    return true;
  }
}

/**
 * "Add a book", the one place where books come into the catalogue: search our catalogue and
 * Open Library / Google Books by title, author or ISBN. Books from outside have a part of their
 * own, because adding one also puts it into the catalogue of all shelves. Every result has
 * "U biblioteku" / "Želim", so several books go on the shelf without leaving the page (an
 * outside hit is stored in the catalogue first, through lookup-book); those books line up on
 * the shelf "Dodato sada" next to the results. Choosing a result's title opens its book page.
 * Before a search the page says how adding works and shows the newest books of the catalogue.
 */
@Component({
  selector: 'app-add-book',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    LucideBookPlus,
    LucideLibrary,
    LucideSearch,
    BookCover,
    BookGallery,
    GlobeIcon,
    InputValue,
    LoadMore,
    MiniShelf,
    Row,
    ShelfActions,
    Shines,
    Skeleton,
  ],
  templateUrl: './add-book.html',
  styleUrl: './add-book.css',
  host: { class: 'block' },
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
    refreshes: false,
  });

  /** The newest books of the catalogue: this is how it grows. */
  private readonly newestOf = resource({
    loader: () => this.books.catalogue(null, { offset: 0, limit: NEWEST }, 'new'),
  });
  protected readonly newest = computed(() =>
    (this.newestOf.value()?.rows ?? []).map((book) => ({ book })),
  );
  protected readonly newestShelf = shelfLookup(() => this.newest().map(({ book }) => book.id));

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
  protected readonly local = computed<FoundRow[]>(() =>
    this.catalogue.items().map((book) => ({
      key: book.id,
      book,
      slug: book.slug,
      about: about(book.authors),
      cover: book,
      hit: null,
      resolve: null,
    })),
  );
  /** Outside hits with the catalogue book they are (already, or stored on this page). */
  protected readonly outer = computed<FoundRow[]>(() => {
    const stored = this.stored();
    return this.hits().map((hit) => {
      const key = hitKey(hit);
      const book = stored.get(key);
      const id = hit.book_id ?? book?.id ?? null;
      return {
        key,
        book: { id, title: hit.title },
        slug: hit.slug ?? book?.slug ?? null,
        about: about(hit.authors, hit.year, hit.publisher),
        cover: {
          id: id ?? key,
          title: hit.title,
          authors: hit.authors,
          cover_url: hit.cover_url,
          cover_c1: null,
          cover_c2: null,
        },
        hit,
        resolve: async () => (await this.store(hit))?.id ?? null,
      };
    });
  });

  /** Where the outside books come from ("Open Library", or both sources). */
  protected readonly sources = computed(() =>
    [...new Set(this.hits().map((hit) => SOURCES[hit.source]))].join(', '),
  );

  protected readonly shelf = shelfLookup(() => [
    ...this.catalogue.items().map((b) => b.id),
    ...this.outer().flatMap((r) => (r.book.id ? [r.book.id] : [])),
  ]);

  /** The books put on the shelf or the wishlist since the page was opened, the last one first. */
  protected readonly added = signal<(MiniBook & { status: ShelfStatus })[]>([]);
  protected readonly owned = computed(() => this.countAdded('owned'));
  protected readonly wished = computed(() => this.countAdded('wishlist'));

  /** The first page of outside results failed (later pages offer to try again). */
  protected readonly outsideFailed = computed(() => this.outside.failed() && !this.outside.ready());
  protected readonly searching = computed(() => this.catalogue.loading() || this.outside.loading());
  protected readonly nothingFound = computed(
    () =>
      !!this.searchable() &&
      !this.waiting() &&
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
    onReturn(() => this.newestOf.reload());
  }

  protected searchable(): string | undefined {
    const term = this.term();
    return term.length >= MIN_QUERY ? term : undefined;
  }

  /**
   * What the reader has typed, before the pause that starts the search: the page leaves its
   * introduction at once, so nothing from it can be clicked by mistake while the search waits.
   */
  protected readonly typed = computed(() => {
    const text = this.text().trim();
    return text.length >= MIN_QUERY ? text : undefined;
  });
  /** The reader typed something the search has not taken yet. */
  protected readonly waiting = computed(() => !!this.typed() && this.typed() !== this.searchable());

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

  protected async choose(row: FoundRow): Promise<void> {
    if (this.importing() || !row.hit) return;
    const slug = (await this.store(row.hit))?.slug;
    if (slug) await this.router.navigate(['/books', slug]);
  }

  protected shelved({ bookId, status }: ShelfActionChange, row: FoundRow): void {
    this.shelf.set(bookId, status);
    const slug = row.slug ?? this.stored().get(row.key)?.slug;
    if (!slug) return;
    this.added.update((books) => [
      { ...row.cover, id: bookId, slug, status },
      ...books.filter((book) => book.id !== bookId),
    ]);
  }

  private countAdded(status: ShelfStatus): number {
    return this.added().filter((book) => book.status === status).length;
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

function about(authors: string[], ...more: (string | number | null | undefined)[]): string {
  return [authors.join(', '), ...more].filter(Boolean).join(' · ');
}

const hitKey = (hit: LookupHit): string => `${hit.source}:${hit.id}`;
