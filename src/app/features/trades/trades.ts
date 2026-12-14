import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { Badges } from '../../core/social/badges';
import {
  type TradeCard,
  type TradeDirection,
  Trades as TradesService,
} from '../../core/social/trades';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const PAGE = 20;

/**
 * "Trades": requests other readers sent for the reader's trade books (Accept / Decline) and
 * the requests the reader sent (Cancel). Once a request is accepted both sides see the other's
 * trade contact. Only signed-in readers get here (requireAuth).
 */
@Component({
  selector: 'app-trades',
  imports: [RouterLink, DatePipe, Avatar, BookCover, LoadMore, Skeleton],
  templateUrl: './trades.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Trades {
  private readonly trades = inject(TradesService);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  protected readonly auth = inject(Auth);

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();
  protected readonly direction = computed<TradeDirection>(() =>
    this.tab() === 'sent' ? 'sent' : 'received',
  );

  protected readonly busy = signal<string | null>(null);

  protected readonly list = pagedResource({
    params: () => (this.auth.user() ? this.direction() : undefined),
    pageSize: PAGE,
    load: (direction, page) => this.trades.list(direction, page),
  });

  /** The reader's own contact: without one, accepted partners have no way to reach them. */
  private readonly myContact = resource({
    params: () => this.auth.user()?.id,
    loader: () => this.trades.contact(),
  });
  protected readonly contactMissing = computed(
    () => this.myContact.hasValue() && !this.myContact.value(),
  );

  protected name(card: TradeCard): string {
    return card.other.display_name || card.other.username;
  }

  protected accept(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.respond(card.id, 'accepted'),
      $localize`:@@trades.toast.accepted:Razmena prihvaćena. Sada vidite kontakt jedno drugog.`,
    );
  }

  protected decline(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.respond(card.id, 'declined'),
      $localize`:@@trades.toast.declined:Zahtev odbijen`,
    );
  }

  protected cancel(card: TradeCard): Promise<void> {
    return this.run(
      card,
      () => this.trades.cancel(card.id),
      $localize`:@@trades.toast.cancelled:Zahtev povučen`,
    );
  }

  private async run(
    card: TradeCard,
    action: () => Promise<boolean>,
    message: string,
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(card.id);
    try {
      if (await action().catch(() => false)) {
        this.toasts.show(message);
        this.list.reload();
        this.badges.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(null);
    }
  }
}
