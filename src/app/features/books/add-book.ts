import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  PLATFORM_ID,
  inject,
  input,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { LucideSearch } from '@lucide/angular';

import { Books, type LookupHit } from '../../core/books/books';
import { injectLang } from '../../core/i18n/locale';
import { BookCover } from '../../shared/ui/book-cover';
import { BookRow } from '../../shared/ui/book-row';
import { Toasts } from '../../shared/ui/toast';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 450;

/**
 * "Add a book": search our catalogue and Open Library / Google Books by title, author or
 * ISBN. Choosing an outside hit stores it in the catalogue (lookup-book) and opens it.
 */
@Component({
  selector: 'app-add-book',
  imports: [RouterLink, LucideSearch, BookCover, BookRow],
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

  protected readonly catalogue = resource({
    params: () => this.searchable(),
    loader: ({ params }) => this.books.searchCatalogue(params),
  });

  /** Outside sources only from the browser: the server page does not wait for them. */
  protected readonly outside = resource({
    params: () => (this.browser ? this.searchable() : undefined),
    loader: ({ params }) => this.books.lookup(params, this.lang),
  });

  /** Outside hits that are not already listed from our catalogue. */
  protected readonly hits = computed<LookupHit[]>(() => {
    const result = this.outside.value();
    if (!result?.ok) return [];
    const local = new Set((this.catalogue.value() ?? []).map((b) => b.slug));
    return result.value.filter((hit) => !hit.slug || !local.has(hit.slug));
  });
  protected readonly outsideFailed = computed(() => {
    const result = this.outside.value();
    return this.outside.status() === 'error' || (!!result && !result.ok);
  });
  protected readonly searching = computed(
    () => this.catalogue.isLoading() || this.outside.isLoading(),
  );
  protected readonly nothingFound = computed(
    () =>
      !!this.searchable() &&
      !this.searching() &&
      this.outside.value()?.ok === true &&
      !(this.catalogue.value() ?? []).length &&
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
