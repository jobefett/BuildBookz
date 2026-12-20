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
import { Router, RouterLink } from '@angular/router';
import { LucideSearch } from '@lucide/angular';

import { Books } from '../../core/books/books';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { Readers } from '../../core/readers/readers';
import { searchWords } from '../../core/search/words';
import { relationLookup } from '../../core/social/relations';
import { InputValue } from '../../shared/forms/input-value';
import { BookList } from '../../shared/ui/book-list';
import { FriendButton } from '../../shared/ui/friend-button';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { LoadMore } from '../../shared/ui/load-more';
import { ReaderCard } from '../../shared/ui/reader-card';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { ViewSwitch } from '../../shared/ui/view-switch';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 300;
const BOOKS = 12;
const READERS = 10;

/** Global search: books (title, author, ISBN) and readers (name, username, city). */
@Component({
  selector: 'app-search-page',
  imports: [
    RouterLink,
    LucideSearch,
    BookList,
    FriendButton,
    GlobeIcon,
    InputValue,
    LoadMore,
    ReaderCard,
    Shines,
    Skeleton,
    ViewSwitch,
  ],
  templateUrl: './search-page.html',
  styles: `
    .further {
      display: grid;
      grid-template-columns: 40px minmax(0, 1fr) auto;
      align-items: center;
      gap: 14px;
      max-width: 760px;
      margin-top: 44px;
      padding: 14px 18px;
      border: 1.5px dashed var(--bb-line-2);
      border-radius: var(--bb-radius-l);
      background: color-mix(in srgb, var(--bb-surface-2) 55%, transparent);
      text-decoration: none;
    }
    .further:hover {
      border-color: var(--bb-accent-text);
    }
    .globe {
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: var(--bb-accent-fill);
      color: var(--bb-accent-ink);
    }
    .further b {
      font-weight: 600;
    }
    .further small {
      color: var(--bb-muted);
      font-size: 14px;
    }
    .go {
      padding: 7px 14px;
      border: 1px solid var(--bb-line-2);
      border-radius: var(--bb-radius);
      background: var(--bb-surface);
      font-size: 14px;
      font-weight: 600;
    }
    @media (max-width: 560px) {
      .further {
        grid-template-columns: 40px minmax(0, 1fr);
      }
      .go {
        display: none;
      }
    }
  `,
  host: { class: 'block' },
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
    pageSize: BOOKS,
    load: (term, page) => this.books.searchCatalogue(term, page),
  });

  protected readonly readerList = pagedResource({
    params: () => this.searchable(),
    pageSize: READERS,
    load: (term, page) => this.readers.listShelves({ query: term }, page),
  });

  protected readonly bookItems = computed(() => this.bookList.items().map((book) => ({ book })));
  /** The shelf buttons on the books that were found. */
  protected readonly shelf = shelfLookup(() => this.bookList.items().map(({ id }) => id));
  /** Every book on the readers' shelves, for the light of the room. */
  protected readonly shelved = computed(() =>
    this.readerList.items().flatMap((reader) => reader.books),
  );
  protected readonly relations = relationLookup(() => this.readerList.items().map(({ id }) => id));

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

  protected shelfLabel(reader: { display_name: string; username: string }): string {
    return $localize`:@@home.shelfOf:Polica, ${reader.display_name || reader.username}:name:`;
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
