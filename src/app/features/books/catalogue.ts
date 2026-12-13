import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { Books } from '../../core/books/books';
import { isGenreId } from '../../core/books/genre-ids';
import { genreLabel } from '../../core/books/genres';
import { pagedResource } from '../../core/data/paged';
import { BookCover } from '../../shared/ui/book-cover';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';

const PAGE = 48;
const GENRE_TABS = 6;

/** The catalogue: every book readers keep, most owned first, with genre tabs. */
@Component({
  selector: 'app-catalogue',
  imports: [RouterLink, DecimalPipe, BookCover, LoadMore, Skeleton],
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

  private readonly genres = resource({ loader: () => this.books.genres() });

  protected readonly tabs = computed(() => {
    const top = (this.genres.value() ?? []).slice(0, GENRE_TABS).map((g) => g.genre);
    const active = this.activeGenre();
    return active && !top.includes(active) ? [...top, active] : top;
  });

  /** Starts over when the genre changes; the last list stays on screen meanwhile. */
  protected readonly list = pagedResource({
    params: () => ({ genre: this.activeGenre() }),
    pageSize: PAGE,
    load: ({ genre }, page) => this.books.catalogue(genre, page),
  });
}
