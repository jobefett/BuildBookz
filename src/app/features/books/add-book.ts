import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  LOCALE_ID,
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
import { Dialog } from '@angular/cdk/dialog';
import { LucideBookPlus, LucideLibrary, LucideSearch } from '@lucide/angular';

import { Books, type FoundBook, LOOKUP_PAGE_SIZE, type LookupHit } from '../../core/books/books';
import { editionLine, languageName } from '../../core/books/edition-name';
import { toIsbn13 } from '../../core/books/isbn';
import { LookupProblem, lookupProblem, tooManyOf } from '../../core/books/lookup-problem';
import type { ShelfStatus } from '../../core/books/shelf';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { onReturn } from '../../core/layout/kept-pages';
import { injectLang } from '../../core/i18n/locale';
import { looseText } from '../../core/search/words';
import { InputValue } from '../../shared/forms/input-value';
import { BookCover } from '../../shared/ui/book-cover';
import { BookGallery } from '../../shared/ui/book-gallery';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { LoadMore } from '../../shared/ui/load-more';
import { type MiniBook, MiniShelf } from '../../shared/ui/mini-shelf';
import { type ShelvedEdition, openEditionDialog } from '../../shared/ui/open-edition-dialog';
import {
  type ShelfActionBook,
  type ShelfActionChange,
  ShelfActions,
} from '../../shared/ui/shelf-actions';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const MIN_QUERY = 2;
const DEBOUNCE_MS = 450;
const CATALOGUE_PAGE = 8;
/** The newest books of the catalogue, shown before the reader searches. */
const NEWEST = 10;

/** A found book, whichever its editions, from our catalogue or from outside. */
interface FoundRow {
  key: string;
  /** The edition that stands for it; its id once it is in our catalogue. */
  book: ShelfActionBook;
  slug: string | null;
  /** Its author, then when it was first published or which edition this is. */
  about: string;
  /** How many editions are on the site, or the name Open Library knows the book by. */
  more: string | null;
  cover: Omit<MiniBook, 'slug'>;
  /** Found by its ISBN: this very edition. */
  exact: boolean;
  /** The outside record it was found by. */
  hit: LookupHit | null;
  /** "Želim" on a hit not in the catalogue yet stores it first. */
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
 * Open Library by title (in any language, also one Open Library does not know), author or ISBN. A
 * result is a book, whatever its editions; "U biblioteku" asks which one the reader has. Books
 * nobody has here yet have a part of their own, because adding one also puts it into the
 * catalogue of all shelves. Several books go on the shelf without leaving the page; they line up
 * on the shelf "Dodato sada" next to the results. Choosing a result's title opens its book page;
 * for a book nobody has here, a dialog with what Open Library says about it, which stores nothing.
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
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lang = injectLang();
  private readonly locale = inject(LOCALE_ID);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  /** `?q=` from the address, so going back returns to the same results. */
  readonly q = input<string | undefined>();

  protected readonly text = signal('');
  /** The query being searched (debounced, trimmed). */
  protected readonly term = signal('');
  protected readonly importing = signal<string | null>(null);
  /** A title nobody knew: offered as the title of the reader's own edition of a book found next. */
  protected readonly missed = signal<string | null>(null);
  /** Outside hits stored in the catalogue on this page (by an action), by hit key. */
  private readonly stored = signal<ReadonlyMap<string, { id: string; slug: string }>>(new Map());

  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly catalogue = pagedResource({
    params: () => this.searchable(),
    pageSize: CATALOGUE_PAGE,
    load: (term, page) => this.books.searchCatalogue(term, page),
  });

  /** The reader searched more than one reader may: what the page says in place of results. */
  protected readonly tooMany = signal<string | null>(null);
  /** Outside sources only from the browser: the server page does not wait for them. */
  protected readonly outside = pagedResource({
    params: () => (this.browser ? this.searchable() : undefined),
    pageSize: LOOKUP_PAGE_SIZE,
    load: async (term, page) => {
      const result = await this.books.lookup(term, this.lang, page.offset / page.limit + 1);
      if (!result.ok) {
        const problem = new LookupProblem(result);
        this.tooMany.set(tooManyOf(problem));
        throw problem;
      }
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

  /**
   * Outside hits, each one once. Open Library takes seconds, our catalogue does not: the hits of
   * the search before are gone at once, not shown next to the books of the new one.
   */
  private readonly hits = computed<LookupHit[]>(() => {
    if (this.outside.stale()) return [];
    const seen = new Set<string>();
    return this.outside.items().filter(({ id }) => !seen.has(id) && !!seen.add(id));
  });
  /** Books somebody has here, or had: found in our catalogue, or outside by another title. */
  protected readonly local = computed<FoundRow[]>(() => {
    const books = onePerStory(this.catalogue.items(), this.term());
    const stories = new Set(books.map((book) => book.story_id));
    const known = this.hits().filter(
      (hit) => hit.story_id && !hit.maybe && !stories.has(hit.story_id),
    );
    return [
      ...books.map((book) => this.bookRow(book)),
      ...known.map((hit) => this.hitRow(hit, null)),
    ];
  });
  /** Outside hits nobody has here, with the catalogue book they became on this page. */
  protected readonly outer = computed(() => this.outsideRows((hit) => !hit.story_id && !hit.maybe));
  /** Books by the author whose articles name the typed title, which nobody can place. */
  protected readonly guesses = computed(() => this.outsideRows((hit) => !!hit.maybe));
  protected readonly guessedAuthor = computed(() => this.guesses()[0]?.hit?.authors[0] ?? null);
  /** For the light of the book under the pointer. */
  protected readonly localBooks = computed(() => this.local().map((row) => row.cover));
  protected readonly exact = computed(() => this.outer().some((row) => row.exact));

  protected readonly shelf = shelfLookup(() => [
    ...this.local().flatMap(({ book }) => (book.id ? [book.id] : [])),
    ...[...this.guesses(), ...this.outer()].flatMap(({ book }) => (book.id ? [book.id] : [])),
  ]);

  /** The books put on the shelf or the wishlist since the page was opened, the last one first. */
  protected readonly added = signal<(MiniBook & { status: ShelfStatus })[]>([]);
  protected readonly owned = computed(() => this.countAdded('owned'));
  protected readonly wished = computed(() => this.countAdded('wishlist'));

  /** The first page of outside results failed (later pages offer to try again). */
  protected readonly outsideFailed = computed(() => this.outside.failed() && !this.outside.ready());
  protected readonly searching = computed(() => this.catalogue.loading() || this.outside.loading());
  /** Open Library has answered this search (or could not), not only the one before. */
  protected readonly outsideAnswered = computed(
    () => (this.outside.ready() && !this.outside.stale()) || this.outsideFailed(),
  );
  /** Open Library answered and has nothing that is not in our catalogue already. */
  protected readonly nothingOutside = computed(
    () =>
      !this.waiting() && this.outsideAnswered() && !this.outsideFailed() && !this.outer().length,
  );
  protected readonly nothingFound = computed(
    () =>
      !!this.searchable() &&
      this.nothingOutside() &&
      !this.catalogue.pending() &&
      !this.searching() &&
      !this.local().length,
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
    effect(() => {
      const term = this.term();
      const missed = untracked(this.missed) ?? '';
      if (this.nothingFound() && !/^[\d\s-]+x?$/i.test(term)) this.missed.set(term);
      // the search is over, or the missed words were only the beginning of a title
      else if (term !== missed && (term.startsWith(missed) || missed.startsWith(term))) {
        this.missed.set(null);
      }
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.timer));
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

  /** More about a book nobody has here; what the reader then chooses is done by its buttons. */
  protected async look(row: FoundRow, actions: ShelfActions): Promise<void> {
    if (!row.hit) return;
    const { openBookInfo } = await import('./book-info-dialog');
    const data = { hit: row.hit, cover: row.cover };
    const choice = await openBookInfo(this.dialog, this.destroyRef, data);
    if (choice === 'editions') await this.browse(row);
    else if (choice) await actions.put(choice);
  }

  /** The title for the reader's own edition: one we found the book by, or did not find at all. */
  protected suggested(row: FoundRow): string | null {
    const typed = row.hit?.maybe ? this.term() : this.missed();
    return row.hit?.known_as ?? (typed && typed[0].toUpperCase() + typed.slice(1));
  }

  protected shelved({ bookId, status, edition }: ShelfActionChange, row: FoundRow): void {
    const slug = edition?.slug ?? row.slug ?? this.stored().get(row.key)?.slug;
    if (!slug) return;
    if (!row.book.id) {
      // the edition the reader chose stands for the hit from now on
      this.stored.update((map) => new Map(map).set(row.key, { id: bookId, slug }));
    }
    if (status === 'owned') this.missed.set(null);
    this.shelf.set(row.book.id ?? bookId, status);
    this.added.update((books) => [
      { ...row.cover, ...edition, id: bookId, slug, status },
      ...books.filter((book) => book.id !== bookId),
    ]);
  }

  /** "Sva izdanja", or straight to "Dodaj svoje izdanje". */
  protected async browse(row: FoundRow, describe = false): Promise<void> {
    const edition: ShelvedEdition | null = await openEditionDialog(this.dialog, this.destroyRef, {
      mode: 'look',
      book: row.cover,
      bookId: row.book.id,
      hit: row.hit,
      describe,
      suggested: this.suggested(row),
    }).catch(() => null);
    if (edition) this.shelved({ bookId: edition.id, status: 'owned', edition }, row);
  }

  private bookRow(book: FoundBook): FoundRow {
    const exact = !!toIsbn13(this.term());
    return {
      key: book.id,
      book,
      slug: book.slug,
      about: exact
        ? about(book.authors, editionLine(book))
        : about(book.authors, firstPublished(book.first_year)),
      more:
        book.edition_count > 1
          ? $localize`:@@addBook.editionsHere:Na sajtu: ${book.edition_count}:count: izdanja`
          : null,
      cover: book,
      exact,
      hit: null,
      resolve: null,
    };
  }

  private outsideRows(which: (hit: LookupHit) => boolean): FoundRow[] {
    const stored = this.stored();
    return this.hits()
      .filter(which)
      .map((hit) => this.hitRow(hit, stored.get(hit.id) ?? null));
  }

  /** `stored`: the catalogue entry it became on this page. */
  private hitRow(hit: LookupHit, stored: { id: string; slug: string } | null): FoundRow {
    const id = hit.book_id ?? stored?.id ?? null;
    const { title, authors, cover_url, original_title, first_year } = hit;
    const first = firstPublished(first_year);
    const drawn = { publisher: hit.publisher, year: hit.year };
    const cover = { title, authors, cover_url, cover_c1: null, cover_c2: null, drawn };
    // an edition with a name of its own, or the one the ISBN names
    const named = hit.exact || !!original_title;
    return {
      key: hit.id,
      book: { ...cover, id },
      slug: hit.slug ?? stored?.slug ?? null,
      about: named
        ? about(
            authors,
            editionLine({ publisher: hit.publisher, published_year: hit.year }),
            languageName(hit.language, this.locale),
          )
        : about(authors, first),
      more: original_title
        ? $localize`:@@addBook.alsoKnownAs:Poznato i kao ${original_title}:title:` +
          (first ? `, ${first}` : '')
        : null,
      cover: { ...cover, id: id ?? hit.id },
      exact: hit.exact,
      hit,
      resolve: async () => (await this.store(hit))?.id ?? null,
    };
  }

  private countAdded(status: ShelfStatus): number {
    return this.added().filter((book) => book.status === status).length;
  }

  /** Stores an outside hit in the catalogue (lookup-book); null after telling the reader why not. */
  private async store(hit: LookupHit): Promise<{ id: string; slug: string } | null> {
    const known = this.stored().get(hit.id);
    if (known) return known;
    this.importing.set(hit.id);
    try {
      const result = await this.books.import(hit.id);
      if (result.ok) {
        this.stored.update((map) => new Map(map).set(hit.id, result.value));
        return result.value;
      }
      this.toasts.show(
        lookupProblem(
          result,
          $localize`:@@addBook.error.failed:Knjigu nije moguće dodati. Pokušaj ponovo.`,
        ),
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

const firstPublished = (year: number | null): string | null =>
  year ? $localize`:@@addBook.firstPublished:prvi put objavljeno ${year}:year:` : null;

/** One edition for each book: the one with the typed title, otherwise the most owned. */
function onePerStory(books: readonly FoundBook[], typed: string): FoundBook[] {
  const text = looseText(typed);
  const shown = new Map<string, FoundBook>();
  for (const book of books) {
    const first = shown.get(book.story_id);
    const better = first && !looseText(first.title).includes(text);
    if (!first || (better && looseText(book.title).includes(text))) shown.set(book.story_id, book);
  }
  return [...shown.values()];
}
