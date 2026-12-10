import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { type BookCard, Books } from '../../core/books/books';
import { isGenreId } from '../../core/books/genre-ids';
import { genreLabel } from '../../core/books/genres';
import { BookCover } from '../../shared/ui/book-cover';

const PAGE = 48;
const GENRE_TABS = 6;

/** The catalogue: every book readers keep, most owned first, with genre tabs. */
@Component({
  selector: 'app-catalogue',
  imports: [RouterLink, DecimalPipe, BookCover],
  templateUrl: './catalogue.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Catalogue {
  private readonly books = inject(Books);
  protected readonly auth = inject(Auth);
  protected readonly genreLabel = genreLabel;

  /** `?genre=` from the address. */
  readonly genre = input<string | undefined>();

  protected readonly activeGenre = computed(() => {
    const genre = this.genre();
    return genre && isGenreId(genre) ? genre : null;
  });
  /** Starts over when the genre changes. */
  protected readonly limit = linkedSignal({ source: this.activeGenre, computation: () => PAGE });

  private readonly genres = resource({ loader: () => this.books.genres() });

  protected readonly tabs = computed(() => {
    const top = (this.genres.value() ?? []).slice(0, GENRE_TABS).map((g) => g.genre);
    const active = this.activeGenre();
    return active && !top.includes(active) ? [...top, active] : top;
  });

  protected readonly list = resource({
    params: () => ({ genre: this.activeGenre(), limit: this.limit() }),
    loader: ({ params }) => this.books.catalogue(params.genre, params.limit + 1),
  });

  /** The last loaded list stays on screen while the next page loads. */
  protected readonly loadedList = linkedSignal<BookCard[] | undefined, BookCard[] | undefined>({
    source: () => this.list.value(),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly cards = computed(() => (this.loadedList() ?? []).slice(0, this.limit()));
  protected readonly hasMore = computed(() => (this.loadedList() ?? []).length > this.limit());

  protected more(): void {
    this.limit.update((n) => n + PAGE);
  }
}
