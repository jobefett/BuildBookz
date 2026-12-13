import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { Readers } from '../../core/readers/readers';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { ReaderEntry } from '../../shared/ui/reader-entry';

const PAGE = 20;

/**
 * "Similar taste": readers whose shelves look most like the signed-in reader's, with the
 * match percentage always visible (similar_readers() in the database explains the score).
 */
@Component({
  selector: 'app-similar',
  imports: [RouterLink, LoadMore, ReaderEntry, Skeleton],
  templateUrl: './similar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Similar {
  private readonly readers = inject(Readers);
  protected readonly auth = inject(Auth);

  protected readonly list = pagedResource({
    params: () => this.auth.user()?.id,
    pageSize: PAGE,
    load: (_user, page) => this.readers.similar(page),
  });

  protected handle(reader: { username: string; city: string | null }): string {
    return [`@${reader.username}`, reader.city].filter(Boolean).join(' · ');
  }
}
