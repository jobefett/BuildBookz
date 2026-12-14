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

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { Readers } from '../../core/readers/readers';
import { relationLookup } from '../../core/social/relations';
import { InputValue } from '../../shared/forms/input-value';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { FriendButton } from '../../shared/ui/friend-button';
import { ReaderEntry } from '../../shared/ui/reader-entry';

type Tab = 'all' | 'city';

const PAGE = 20;
const DEBOUNCE_MS = 300;

/**
 * Readers: everyone with a username, the most books first, with a filter (name, username or
 * city) and, for a signed-in reader with a city, the readers from their city.
 */
@Component({
  selector: 'app-people',
  imports: [RouterLink, FriendButton, InputValue, LoadMore, ReaderEntry, Skeleton],
  templateUrl: './people.html',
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
    load: (filter, page) => this.readers.list(filter, page),
  });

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
