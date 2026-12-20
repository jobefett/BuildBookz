import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { LucideSearch } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { type PreviewBook, Readers } from '../../core/readers/readers';
import { relationLookup } from '../../core/social/relations';
import { InputValue } from '../../shared/forms/input-value';
import { FriendButton } from '../../shared/ui/friend-button';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead, firstShown, uniqueBooks } from '../../shared/ui/page-head';
import { ReaderCard } from '../../shared/ui/reader-card';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';

type Tab = 'all' | 'city';

const PAGE = 20;
const DEBOUNCE_MS = 300;

/**
 * Readers: everyone with a username and their shelf in miniature, the most books first, with a
 * filter (name, username or city) and, for a signed-in reader with a city, the readers from
 * their city.
 */
@Component({
  selector: 'app-people',
  imports: [
    RouterLink,
    LucideSearch,
    FriendButton,
    InputValue,
    LoadMore,
    PageHead,
    ReaderCard,
    Shines,
    Skeleton,
  ],
  templateUrl: './people.html',
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class People {
  private readonly readers = inject(Readers);
  private readonly router = inject(Router);
  protected readonly auth = inject(Auth);

  /** `?q=` and `?tab=` from the address. */
  readonly q = input<string | undefined>();
  readonly tab = input<string | undefined>();

  protected readonly text = signal('');
  private readonly term = signal('');
  private timer: ReturnType<typeof setTimeout> | undefined;

  protected readonly myCity = computed(() => this.auth.profile()?.city?.trim() || null);
  protected readonly activeTab = computed<Tab>(() =>
    this.tab() === 'city' && this.myCity() ? 'city' : 'all',
  );

  protected readonly list = pagedResource({
    params: () => ({
      query: this.term(),
      city: this.activeTab() === 'city' ? this.myCity() : null,
      excludeMe: true,
    }),
    pageSize: PAGE,
    load: (filter, page) => this.readers.listShelves(filter, page),
  });

  /** Every book on the shelves, for the light of the room. */
  protected readonly shelved = computed(() => this.list.items().flatMap((reader) => reader.books));
  protected readonly wall = firstShown<PreviewBook>(() => uniqueBooks(this.shelved()));

  /** Connect / Accept / Friend buttons for the readers on screen. */
  protected readonly relations = relationLookup(() => this.list.items().map((reader) => reader.id));

  constructor() {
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
    void this.router.navigate([], {
      queryParams: { q: term || null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
