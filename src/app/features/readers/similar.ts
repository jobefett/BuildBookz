import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { Readers } from '../../core/readers/readers';
import { relationLookup } from '../../core/social/relations';
import { BookRow } from '../../shared/ui/book-row';
import { FriendButton } from '../../shared/ui/friend-button';
import { LoadMore } from '../../shared/ui/load-more';
import { ReaderEntry } from '../../shared/ui/reader-entry';
import { Skeleton } from '../../shared/ui/skeleton';

type Tab = 'readers' | 'books';

const PAGE = 20;

/**
 * "Similar taste": readers whose shelves look most like the signed-in reader's, with the
 * match percentage always visible (similar_readers() in the database explains the score),
 * and "Books for you": what those readers rated 4 or 5 that the reader has not shelved yet
 * (recommended_books()).
 */
@Component({
  selector: 'app-similar',
  imports: [RouterLink, BookRow, FriendButton, LoadMore, ReaderEntry, Skeleton],
  templateUrl: './similar.html',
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

  /** Connect / Accept / Friend buttons for the readers on screen. */
  protected readonly relations = relationLookup(() => this.list.items().map((reader) => reader.id));

  protected handle(reader: { username: string; city: string | null }): string {
    return [`@${reader.username}`, reader.city].filter(Boolean).join(' · ');
  }
}
