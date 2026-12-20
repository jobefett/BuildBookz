import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  LucideArrowLeftRight,
  LucideCheck,
  LucideHeart,
  LucideMessageCircle,
} from '@lucide/angular';

import type { TradeCard, TradeCopy } from '../../core/social/trades';
import { Avatar } from '../../shared/ui/avatar';
import { BookObject } from '../../shared/ui/book';
import { bookColors } from '../../shared/ui/book-colors';
import { ConditionTag } from '../../shared/ui/condition-tag';

/** The two sides of a trade as the signed-in reader sees them; null: no book on that side. */
export function sidesOf(card: TradeCard): { gets: TradeCopy | null; gives: TradeCopy | null } {
  return card.role === 'owner'
    ? { gets: card.offered, gives: card.book }
    : { gets: card.book, gives: card.offered };
}

/**
 * A request or an offer as a swap ticket: what the reader gets ⇄ what they give, the note and,
 * once it is accepted, the other reader's contact; behind the perforation its state and what
 * can be done about it.
 */
@Component({
  selector: 'app-trade-ticket',
  imports: [
    Avatar,
    BookObject,
    ConditionTag,
    DatePipe,
    LucideArrowLeftRight,
    LucideCheck,
    LucideHeart,
    LucideMessageCircle,
    NgTemplateOutlet,
    RouterLink,
  ],
  templateUrl: './trade-ticket.html',
  styleUrl: './trade-ticket.css',
  host: { class: 'block', '[style.--c2]': 'accent()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TradeTicket {
  readonly card = input.required<TradeCard>();
  /** One of the ticket's actions is being stored. */
  readonly busy = input(false);

  readonly accept = output<void>();
  readonly decline = output<void>();
  readonly withdraw = output<void>();
  readonly complete = output<void>();
  /** The reader said what their own copy is like. */
  readonly copyChanged = output<void>();

  protected readonly sides = computed(() => sidesOf(this.card()));
  protected readonly accent = computed(() => bookColors(this.card().book).c2);
  protected readonly name = computed(() => {
    const { display_name, username } = this.card().other;
    return display_name || username;
  });
  protected readonly getsLabel = $localize`:@@trades.gets:Dobijaš`;
  protected readonly givesLabel = $localize`:@@trades.gives:Daješ`;
}
