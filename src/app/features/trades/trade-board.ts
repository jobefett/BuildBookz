import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import type { ListedBook, ListedReader, TradeListing } from '../../core/books/books';
import type { ShelfLookup } from '../../core/books/shelf-lookup';
import { type OpenRequests, type TradeRole, pairKey } from '../../core/social/trades';
import { AskTrade } from '../../shared/ui/ask-trade';
import { Avatar } from '../../shared/ui/avatar';
import { BookObject } from '../../shared/ui/book';
import { bookColors } from '../../shared/ui/book-colors';
import { ConditionTag } from '../../shared/ui/condition-tag';
import { OfferTrade } from '../../shared/ui/offer-trade';
import { Shines } from '../../shared/ui/shines';

/** A reader asked for a book, or was offered one, from the board. */
export interface BoardAction {
  book: ListedBook['book'];
  reader: ListedReader;
}

/**
 * "Nude se" and "Traže se": every book once, in the light of its cover, with all the readers
 * who offer it (and what their copies are like) or want it, and what the signed-in reader can
 * do about each.
 */
@Component({
  selector: 'app-trade-board',
  imports: [AskTrade, Avatar, BookObject, ConditionTag, OfferTrade, RouterLink, Shines],
  templateUrl: './trade-board.html',
  styleUrl: './trade-board.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TradeBoard {
  readonly kind = input.required<TradeListing>();
  readonly items = input.required<readonly ListedBook[]>();
  /** The list's name for screen readers. */
  readonly label = input.required<string>();
  /** The signed-in reader's own status of each book. */
  readonly shelf = input.required<ShelfLookup>();
  readonly open = input.required<OpenRequests>();
  /** Rows of the previous parameters stay on screen, faded, while new ones load. */
  readonly busy = input(false);

  readonly asked = output<BoardAction>();
  readonly offered = output<BoardAction>();

  protected readonly accent = (book: ListedBook['book']) => bookColors(book).c2;
  protected readonly booksOf = (items: readonly ListedBook[]) => items.map(({ book }) => book);

  protected askedOf(book: ListedBook['book'], reader: ListedReader): TradeRole | null {
    return this.open().asked.get(pairKey(reader.id, book.id)) ?? null;
  }

  protected offeredOf(book: ListedBook['book'], reader: ListedReader): TradeRole | null {
    return this.open().offered.get(pairKey(reader.id, book.id)) ?? null;
  }
}
