import { Injectable, computed, inject, linkedSignal, resource, signal } from '@angular/core';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Friends } from './friends';
import { Trades } from './trades';

/**
 * The counts on the menu: friend requests and trade requests waiting for the signed-in
 * reader. Loaded when the reader changes and refreshed after navigation and after every
 * action (live updates come with Realtime later). A resource, so the server waits for it.
 */
@Injectable({ providedIn: 'root' })
export class Badges {
  private readonly auth = inject(Auth);
  private readonly supabase = inject(Supabase);
  private readonly friends = inject(Friends);
  private readonly trades = inject(Trades);

  private readonly generation = signal(0);

  private readonly counts = resource({
    params: () => {
      const user = this.auth.user()?.id;
      return user && this.supabase.client ? { user, generation: this.generation() } : undefined;
    },
    loader: ({ params }) => {
      const load = () =>
        Promise.all([this.friends.incomingCount(), this.trades.incomingCount()]).catch(() => [
          0, 0,
        ]);
      // the first load is rendered on the server; the browser reuses it during hydration
      return params.generation === 0 ? this.supabase.cached(`badges.${params.user}`, load) : load();
    },
  });

  /** The last known counts stay on screen while a refresh loads. */
  private readonly last = linkedSignal<
    { value: number[] | undefined; signedIn: boolean },
    readonly number[]
  >({
    source: () => ({
      value: this.counts.hasValue() ? this.counts.value() : undefined,
      signedIn: this.auth.signedIn(),
    }),
    computation: ({ value, signedIn }, previous) =>
      signedIn ? (value ?? previous?.value ?? [0, 0]) : [0, 0],
  });

  readonly friendRequests = computed(() => this.last()[0] ?? 0);
  readonly tradeRequests = computed(() => this.last()[1] ?? 0);

  /** Asks the database again (after an action, or a navigation). */
  refresh(): void {
    this.generation.update((value) => value + 1);
  }
}
