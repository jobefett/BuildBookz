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
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { Stats } from '../../core/stats/stats';
import { BookCover } from '../../shared/ui/book-cover';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { LoadMore } from '../../shared/ui/load-more';
import { ShelfActions } from '../../shared/ui/shelf-actions';
import { Skeleton } from '../../shared/ui/skeleton';

const PAGE = 48;

/** The catalogue: every book readers keep, most owned first, with the genre filter. */
@Component({
  selector: 'app-catalogue',
  imports: [RouterLink, DecimalPipe, BookCover, GenreFilter, LoadMore, ShelfActions, Skeleton],
  templateUrl: './catalogue.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Catalogue {
  private readonly books = inject(Books);
  private readonly stats = inject(Stats);
  protected readonly auth = inject(Auth);

  /** `?genre=` from the address. */
  readonly genre = input<string | undefined>();

  protected readonly activeGenre = computed(() => {
    const genre = this.genre();
    return genre && isGenreId(genre) ? genre : null;
  });

  protected readonly genres = resource({ loader: () => this.books.genres() });
  private readonly totals = resource({ loader: () => this.stats.totals() });
  protected readonly total = computed(() => this.totals.value()?.book_count ?? 0);

  /** The number of books in the chosen genre, or in the whole catalogue. */
  protected readonly shownCount = computed(() => {
    const genre = this.activeGenre();
    if (!genre) return this.total();
    return this.genres.value()?.find((g) => g.genre === genre)?.book_count ?? 0;
  });

  /** Starts over when the genre changes; the last list stays on screen meanwhile. */
  protected readonly list = pagedResource({
    params: () => ({ genre: this.activeGenre() }),
    pageSize: PAGE,
    load: ({ genre }, page) => this.books.catalogue(genre, page),
  });

  /** The reader's shelf status of each listed book, for "U biblioteku" / "Želim". */
  protected readonly shelf = shelfLookup(() => this.list.items().map((b) => b.id));
}
