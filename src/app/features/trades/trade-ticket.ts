import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  LucideArrowLeftRight,
  LucideCheck,
  LucideDynamicIcon,
  LucideHeart,
  LucideMessageCircle,
  LucidePlus,
} from '@lucide/angular';

import type { TradeCard, TradeCopy } from '../../core/social/trades';
import { Avatar } from '../../shared/ui/avatar';
import { BookObject } from '../../shared/ui/book';
import { bookColors } from '../../shared/ui/book-colors';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { failText } from './fail-reasons';
import { ALERT_ICON, GIFT_ICON, HOURGLASS_ICON } from './trade-icons';

/** The two sides of a trade as the signed-in reader sees them; null: no book on that side. */
export function sidesOf(card: TradeCard): { gets: TradeCopy | null; gives: TradeCopy | null } {
  return card.role === 'owner'
    ? { gets: card.offered, gives: card.book }
    : { gets: card.book, gives: card.offered };
}

/**
 * What stands on the side of a ticket without a book: a gift (given, or asked for), or the book
 * the requester still chooses in answer to an owner's offer.
 */
export type EmptySide = 'gift' | 'askedGift' | 'choose';

export function emptySideOf(card: TradeCard): EmptySide {
  if (!card.gift && card.initiator === 'owner') return 'choose';
  return card.initiator === 'owner' ? 'gift' : 'askedGift';
}

/**
 * A request or an offer as a swap ticket: what the reader gets ⇄ what they give, the note and,
 * once it is accepted, the other reader's contact; behind the perforation its state and what
 * can be done about it. An owner's offer that leaves the book in return to the other reader is
 * answered with one ("Izaberi šta daješ"), which the owner then confirms; an accepted trade is
 * either done or did not happen, with the reason both readers see.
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
    LucideDynamicIcon,
    LucideHeart,
    LucideMessageCircle,
    LucidePlus,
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
  /** The reader chooses the book they give for an owner's offer. */
  readonly answer = output<void>();
  readonly complete = output<void>();
  /** The reader says the accepted trade did not happen. */
  readonly fail = output<void>();
  /** The reader said what their own copy is like. */
  readonly copyChanged = output<void>();

  protected readonly gift = GIFT_ICON;
  protected readonly hourglass = HOURGLASS_ICON;
  protected readonly alert = ALERT_ICON;

  protected readonly sides = computed(() => sidesOf(this.card()));
  protected readonly empty = computed(() => emptySideOf(this.card()));
  protected readonly accent = computed(() => bookColors(this.card().book).c2);
  protected readonly name = computed(() => {
    const { display_name, username } = this.card().other;
    return display_name || username;
  });
  /** Who chose the book in return, said under it. */
  protected readonly hints = computed(() => {
    const card = this.card();
    const mine = card.role === 'owner';
    if (!card.offered) return { gets: null, gives: null };
    if (card.answered) {
      return mine
        ? { gets: $localize`:@@trades.hint.answered:Izabrano u odgovoru`, gives: null }
        : { gets: null, gives: $localize`:@@trades.hint.myAnswer:Tvoj izbor u odgovoru` };
    }
    if (card.initiator !== 'owner') return { gets: null, gives: null };
    return mine
      ? { gets: $localize`:@@trades.hint.myPick:Tvoj izbor sa liste za razmenu`, gives: null }
      : {
          gets: null,
          gives: $localize`:@@trades.hint.theirPick:${this.name()}:name: je bira sa tvoje liste za razmenu`,
        };
  });
  /** What the reader's own confirmation already changed on their shelf, said when the trade failed. */
  protected readonly shelfChange = computed(() => {
    const { gets, gives } = this.sides();
    const after = $localize`:@@trades.failed.fix:Ništa se ne vraća samo; ako treba, ispravi policu.`;
    if (gets && gives) {
      return `${$localize`:@@trades.failed.both:Tvoja potvrda je već promenila tvoju policu: „${gets.title}:gets:“ je u biblioteci, „${gives.title}:gives:“ više nije.`} ${after}`;
    }
    if (gets) {
      return `${$localize`:@@trades.failed.gets:Tvoja potvrda je već promenila tvoju policu: „${gets.title}:gets:“ je u biblioteci.`} ${after}`;
    }
    return `${$localize`:@@trades.failed.gives:Tvoja potvrda je već promenila tvoju policu: „${gives?.title ?? ''}:gives:“ više nije u biblioteci.`} ${after}`;
  });
  protected readonly reason = computed(() => {
    const failure = this.card().failure;
    return failure ? failText(failure.reason, failure.note) : '';
  });
  protected readonly getsLabel = $localize`:@@trades.gets:Dobijaš`;
  protected readonly givesLabel = $localize`:@@trades.gives:Daješ`;
}
