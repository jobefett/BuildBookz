import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { type PreviewBook, Readers } from '../../core/readers/readers';
import { relationLookup } from '../../core/social/relations';
import { Avatar } from '../../shared/ui/avatar';
import { BookList, BookNote } from '../../shared/ui/book-list';
import { FriendButton } from '../../shared/ui/friend-button';
import { LoadMore } from '../../shared/ui/load-more';
import { MatchRing } from '../../shared/ui/match-ring';
import { MiniShelf } from '../../shared/ui/mini-shelf';
import { PageHead, firstShown } from '../../shared/ui/page-head';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { ViewSwitch } from '../../shared/ui/view-switch';

type Tab = 'readers' | 'books';

const PAGE = 20;

/**
 * "Similar taste": readers whose shelves look most like the signed-in reader's, with the
 * match (similar_readers() in the database explains the score) and their shelf in miniature,
 * the shared books first and in full colour (similar_shelves()),
 * and "Books for you": what those readers rated 4 or 5 that the reader has not shelved yet
 * (recommended_books()).
 */
@Component({
  selector: 'app-similar',
  imports: [
    RouterLink,
    Avatar,
    BookList,
    BookNote,
    FriendButton,
    LoadMore,
    MatchRing,
    MiniShelf,
    PageHead,
    Shines,
    Skeleton,
    ViewSwitch,
  ],
  templateUrl: './similar.html',
  styleUrl: './similar.css',
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Similar {
  private readonly readers = inject(Readers);
  protected readonly auth = inject(Auth);

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();
  protected readonly activeTab = computed<Tab>(() =>
    this.tab() === 'books' ? 'books' : 'readers',
  );

  protected readonly list = pagedResource({
    params: () => (this.activeTab() === 'readers' ? this.auth.user()?.id : undefined),
    pageSize: PAGE,
    load: (_user, page) => this.readers.similar(page),
  });

  protected readonly books = pagedResource({
    params: () => (this.activeTab() === 'books' ? this.auth.user()?.id : undefined),
    pageSize: PAGE,
    load: (_user, page) => this.readers.recommended(page),
  });

  protected readonly recommended = computed(() =>
    this.books.items().map((book) => ({ book, likedBy: book.recommender_count })),
  );
  /** The reader's shelf status of each recommended book, for "U biblioteku" / "Želim". */
  protected readonly shelf = shelfLookup(() => this.books.items().map((book) => book.id));

  /** Every book on the shelves, for the light of the room. */
  protected readonly shelved = computed(() => this.list.items().flatMap((reader) => reader.books));
  /** Behind the header: what the open tab showed first. */
  protected readonly wall = firstShown<PreviewBook>(() =>
    this.activeTab() === 'books' ? this.books.items() : unique(this.shelved()),
  );

  /** Connect / Accept / Friend buttons for the readers on screen. */
  protected readonly relations = relationLookup(() => this.list.items().map((reader) => reader.id));

  protected shelfLabel(reader: { display_name: string; username: string }): string {
    const name = reader.display_name || reader.username;
    return $localize`:@@similar.shelf:Polica, zajedničke knjige prve: ${name}:name:`;
  }
}

/** The same book often stands on several of these shelves; the wall shows it once. */
function unique<T extends { id: string }>(books: readonly T[]): T[] {
  return [...new Map(books.map((book) => [book.id, book])).values()];
}
