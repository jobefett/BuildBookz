import { Injectable, computed, inject, linkedSignal, resource, signal } from '@angular/core';

import { Auth } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import { Friends } from './friends';
import { Live } from './live';
import { Messages } from './messages';
import { tradesWaiting } from './trades-waiting';

/**
 * The counts on the menu: friend requests and trades waiting for the signed-in reader, and
 * unread messages. Loaded when the reader changes, refreshed after navigation,
 * after every action and on every live update (Realtime). A resource, so the server waits
 * for it.
 */
@Injectable({ providedIn: 'root' })
export class Badges {
  private readonly auth = inject(Auth);
  private readonly supabase = inject(Supabase);
  private readonly friends = inject(Friends);
  private readonly messages = inject(Messages);

  private readonly generation = signal(0);

  private readonly counts = resource({
    params: () => {
      const user = this.auth.user()?.id;
      return user && this.supabase.client ? { user, generation: this.generation() } : undefined;
    },
    loader: ({ params }) => {
      const load = () =>
        Promise.all([
          this.friends.incomingCount(),
          tradesWaiting(this.supabase, params.user),
          this.messages.unreadCount(),
        ])
          .then(([friends, trades, messages]) => [friends, trades.received, messages, trades.sent])
          .catch(() => [0, 0, 0, 0]);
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
      signedIn ? (value ?? previous?.value ?? [0, 0, 0, 0]) : [0, 0, 0, 0],
  });

  readonly friendRequests = computed(() => this.last()[0] ?? 0);
  /** Trade requests and offers waiting for the reader's answer ("Primljeni"). */
  readonly tradesReceived = computed(() => this.last()[1] ?? 0);
  /** Books other readers chose in answer to the reader's offers, to confirm ("Poslati"). */
  readonly tradesSent = computed(() => this.last()[3] ?? 0);
  /** Everything about trades that waits for the reader (the menu). */
  readonly tradeRequests = computed(() => this.tradesReceived() + this.tradesSent());
  readonly unreadMessages = computed(() => this.last()[2] ?? 0);

  constructor() {
    // every live event can change a count: a message arrived, was deleted or was read (also
    // in another tab), a request came in or was answered, or the connection came back
    inject(Live).events.subscribe(() => this.refresh());
  }

  /** Asks the database again (after an action, a navigation or a live update). */
  refresh(): void {
    this.generation.update((value) => value + 1);
  }
}
