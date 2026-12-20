import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  resource,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { Books } from '../../core/books/books';
import { guideClosed } from '../../core/guide/guide-state';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { Readers } from '../../core/readers/readers';
import { Stats } from '../../core/stats/stats';
import { Look } from '../../core/theme/look';
import { Avatar } from '../../shared/ui/avatar';
import { BookGallery } from '../../shared/ui/book-gallery';
import { CoverWall } from '../../shared/ui/cover-wall';
import { MiniShelf } from '../../shared/ui/mini-shelf';
import { Shines } from '../../shared/ui/shines';

const WALL = 24;
const STRIP = 10;
const SHELVES = 6;
/** A mini shelf of this many books fills a reader's card. */
const SHELF_BOOKS = 22;
/** The guide's invitation comes once the page has settled and the reader had a look at it. */
const INVITE_AFTER_MS = 1200;

/**
 * Home for guests: the invitation over a wall of covers from the catalogue, the books most
 * readers keep, and some readers with their shelves in miniature. A first visit is also invited
 * into the mini guide, until it is closed.
 */
@Component({
  selector: 'app-guest-home',
  imports: [RouterLink, Avatar, BookGallery, CoverWall, MiniShelf, Shines],
  templateUrl: './guest-home.html',
  styleUrl: './guest-home.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuestHome {
  protected readonly look = inject(Look);
  private readonly books = inject(Books);
  private readonly readers = inject(Readers);
  private readonly stats = inject(Stats);

  private readonly popular = resource({
    loader: () => this.books.catalogue(null, { offset: 0, limit: WALL }),
  });
  private readonly totalsOf = resource({ loader: () => this.stats.totals() });
  private readonly shelvesOf = resource({
    loader: () => this.readers.shelves(SHELVES, SHELF_BOOKS),
  });

  protected readonly wall = computed(() => this.popular.value()?.rows ?? []);
  protected readonly strip = computed(() =>
    this.wall()
      .filter((book) => book.owner_count > 0)
      .slice(0, STRIP)
      .map((book) => ({ book })),
  );
  protected readonly totals = computed(() => this.totalsOf.value() ?? null);
  protected readonly shelves = computed(() => this.shelvesOf.value() ?? []);

  /** Every book on the page, for the light of the room. */
  protected readonly shown = computed(() => [
    ...this.wall(),
    ...this.shelves().flatMap((shelf) => shelf.books),
  ]);

  /** A guest's shelf buttons lead to sign-in. */
  protected readonly shelf = shelfLookup(() => []);

  constructor() {
    const injector = inject(Injector);
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      if (guideClosed()) return;
      const timer = setTimeout(async () => {
        const { openGuide } = await import('../../core/guide/guide');
        if (!destroyed.destroyed) openGuide(injector, 'home');
      }, INVITE_AFTER_MS);
      destroyed.onDestroy(() => clearTimeout(timer));
    });
  }

  protected shelfLabel(name: string): string {
    return $localize`:@@home.shelfOf:Polica, ${name}:name:`;
  }
}
