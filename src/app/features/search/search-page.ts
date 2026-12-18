import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { LucideSearch } from '@lucide/angular';

import { Books } from '../../core/books/books';
import { pagedResource } from '../../core/data/paged';
import { Readers } from '../../core/readers/readers';
import { searchWords } from '../../core/search/words';
import { InputValue } from '../../shared/forms/input-value';
import { BookRow } from '../../shared/ui/book-row';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { ReaderEntry } from '../../shared/ui/reader-entry';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 300;
const PAGE = 10;

/** Global search: books (title, author, ISBN) and readers (name, username, city). */
@Component({
  selector: 'app-search-page',
  imports: [
    RouterLink,
    DecimalPipe,
    LucideSearch,
    BookRow,
    InputValue,
    LoadMore,
    ReaderEntry,
    Skeleton,
  ],
  templateUrl: './search-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPage {
  private readonly books = inject(Books);
  private readonly readers = inject(Readers);
  private readonly router = inject(Router);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('field');

  /** `?q=` from the address. */
  readonly q = input<string | undefined>();

  protected readonly text = signal('');
  /** The query being searched (debounced, trimmed). */
  protected readonly term = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly examples = [
    $localize`:@@search.example.author:Asimov`,
    $localize`:@@search.example.title:Dune`,
    $localize`:@@search.example.city:Beograd`,
    $localize`:@@search.example.surname:Simmons`,
  ];

  /** The query when it is long enough and has at least one word. */
  protected readonly searchable = computed(() => {
    const term = this.term();
    return term.length >= MIN_QUERY && searchWords(term).length ? term : undefined;
  });

  protected readonly bookList = pagedResource({
    params: () => this.searchable(),
    pageSize: PAGE,
    load: (term, page) => this.books.searchCatalogue(term, page),
  });

  protected readonly readerList = pagedResource({
    params: () => this.searchable(),
    pageSize: PAGE,
    load: (term, page) => this.readers.list({ query: term }, page),
  });

  protected readonly searching = computed(
    () => this.bookList.loading() || this.readerList.loading(),
  );
  protected readonly nothingFound = computed(
    () =>
      !!this.searchable() &&
      !this.searching() &&
      this.bookList.ready() &&
      this.readerList.ready() &&
      !this.bookList.items().length &&
      !this.readerList.items().length,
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
    void this.router.navigate([], { queryParams: { q: term || null }, replaceUrl: true });
  }

  protected try(example: string): void {
    this.text.set(example);
    this.commit();
    this.input()?.nativeElement.focus();
  }
}
