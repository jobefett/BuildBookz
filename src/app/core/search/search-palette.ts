import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  type Injector,
  afterRenderEffect,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { Router } from '@angular/router';
import {
  LucideCornerDownLeft,
  LucideDynamicIcon,
  type LucideIconInput,
  LucideSearch,
  LucideX,
} from '@lucide/angular';

import { type BookCard, Books } from '../books/books';
import { NavMenu } from '../layout/nav-menu';
import { type ReaderCard, Readers } from '../readers/readers';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { looseText, searchWords } from './words';

const DEBOUNCE_MS = 200;
const MIN_QUERY = 2;

interface Found {
  term: string;
  books: BookCard[];
  readers: ReaderCard[];
}

/** One line of the results: what it shows and where Enter or a click leads. */
interface Option {
  index: number;
  link: unknown[];
  query?: Record<string, string>;
  book?: BookCard;
  reader?: ReaderCard;
  label?: string;
  icon?: LucideIconInput;
  /** "Potraži i van našeg sajta": the Add a book page looks further. */
  outside?: string;
}

interface Group {
  id: string;
  label: string;
  options: Option[];
}

/**
 * Search from anywhere (Ctrl K, "/" or the search button): books, readers and pages while the
 * reader types. WAI-ARIA combobox: focus stays in the field, arrows move the chosen line,
 * Enter opens it. The full lists are on the search page, one line below the results; the last
 * line looks for the text outside the site, on the Add a book page.
 */
@Component({
  selector: 'bb-search-palette',
  imports: [
    LucideCornerDownLeft,
    LucideDynamicIcon,
    LucideSearch,
    LucideX,
    Avatar,
    BookCover,
    GlobeIcon,
  ],
  templateUrl: './search-palette.html',
  styleUrl: './search-palette.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchPalette {
  private readonly books = inject(Books);
  private readonly readers = inject(Readers);
  private readonly menu = inject(NavMenu);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  protected readonly ref = inject<DialogRef<void>>(DialogRef);

  protected readonly text = signal('');
  /** What is searched for: the text, once typing pauses. */
  private readonly term = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  private readonly found = resource({
    params: () => this.term(),
    loader: async ({ params: term }): Promise<Found> => {
      const searchable = term.length >= MIN_QUERY && searchWords(term).length > 0;
      if (!searchable) {
        const top = await this.books.catalogue(null, { offset: 0, limit: 8 });
        const books = top.rows.filter(({ lead }) => lead !== false).slice(0, 4);
        return { term, books, readers: [] };
      }
      const [books, readers] = await Promise.all([
        this.books.searchCatalogue(term, { offset: 0, limit: 6 }),
        this.readers.list({ query: term }, { offset: 0, limit: 4 }),
      ]);
      return { term, books: books.rows, readers: readers.rows };
    },
  });

  /** The last answer stays on screen while the next one loads. */
  private readonly shown = linkedSignal<Found | undefined, Found | null>({
    source: () => (this.found.hasValue() ? this.found.value() : undefined),
    computation: (next, previous) => next ?? previous?.value ?? null,
  });

  protected readonly busy = computed(
    () => this.found.isLoading() || this.text().trim() !== this.term(),
  );
  protected readonly failed = computed(() => !!this.found.error());

  protected readonly groups = computed<Group[]>(() => {
    const found = this.shown();
    const term = this.text().trim();
    const plain = looseText(term);
    let index = 0;
    const groups: Group[] = [];
    const add = (id: string, label: string, options: Omit<Option, 'index'>[]) => {
      if (options.length) {
        groups.push({ id, label, options: options.map((o) => ({ ...o, index: index++ })) });
      }
    };

    const searched = !!found && found.term.length >= MIN_QUERY;
    add(
      'books',
      searched ? $localize`:@@nav.books:Knjige` : $localize`:@@palette.top:Najviše na policama`,
      (found?.books ?? []).map((book) => ({ link: ['/books', book.slug], book })),
    );
    add(
      'readers',
      $localize`:@@nav.people:Čitaoci`,
      (found?.readers ?? []).map((reader) => ({ link: ['/u', reader.username], reader })),
    );
    const pages = [this.menu.home, ...this.menu.groups().flatMap((group) => group.items)];
    add(
      'pages',
      $localize`:@@palette.pages:Stranice`,
      pages
        .filter((page) => !plain || looseText(page.label).includes(plain))
        .map((page) => ({ link: [page.path], label: page.label, icon: page.icon })),
    );
    if (term.length >= MIN_QUERY) {
      add('all', $localize`:@@search.title:Pretraga`, [
        {
          link: ['/search'],
          query: { q: term },
          label: $localize`:@@palette.all:Svi rezultati za „${term}:term:“`,
          icon: LucideSearch,
        },
      ]);
      add('outside', $localize`:@@palette.outside.group:Van sajta`, [
        { link: ['/books/add'], query: { q: term }, outside: term },
      ]);
    }
    return groups;
  });

  private readonly options = computed(() => this.groups().flatMap((group) => group.options));
  /** The chosen line; the first one again whenever the results change. */
  protected readonly active = linkedSignal({ source: this.options, computation: () => 0 });

  protected readonly nothing = computed(() => {
    const found = this.shown();
    return (
      !!found &&
      found.term.length >= MIN_QUERY &&
      !this.busy() &&
      !found.books.length &&
      !found.readers.length
    );
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
    // the chosen line stays in view while the arrows move through a long list
    afterRenderEffect(() => {
      this.document
        .getElementById(`bb-pal-${this.active()}`)
        ?.scrollIntoView?.({ block: 'nearest' });
    });
  }

  protected onInput(value: string): void {
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.term.set(value.trim()), DEBOUNCE_MS);
  }

  protected move(event: Event, step: 1 | -1): void {
    event.preventDefault();
    const count = this.options().length;
    if (count) this.active.update((at) => (at + step + count) % count);
  }

  /** Enter: the chosen line, or the search page when the results are still for an older text. */
  protected enter(event: Event): void {
    event.preventDefault();
    const term = this.text().trim();
    const chosen = this.options()[this.active()];
    if (this.busy() && this.active() === 0 && term.length >= MIN_QUERY) {
      this.open({ link: ['/search'], query: { q: term } });
    } else if (chosen) {
      this.open(chosen);
    }
  }

  protected open(option: Pick<Option, 'link' | 'query'>): void {
    this.ref.close();
    void this.router.navigate(option.link, { queryParams: option.query });
  }
}

/** Loaded on first use (`import('../search/search-palette')`), so it is not in every page. */
export function openSearchPalette(injector: Injector): void {
  const dialog = injector.get(Dialog);
  if (dialog.openDialogs.length) return;
  dialog.open(SearchPalette, {
    positionStrategy: injector.get(Overlay).position().global().top('12vh').centerHorizontally(),
    width: 'min(620px, calc(100vw - 32px))',
    backdropClass: 'bb-backdrop',
    ariaLabel: $localize`:@@search.title:Pretraga`,
  });
}
