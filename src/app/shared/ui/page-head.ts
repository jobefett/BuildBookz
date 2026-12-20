import {
  ChangeDetectionStrategy,
  Component,
  type Signal,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import { Look } from '../../core/theme/look';
import { CoverWall, type WallBook } from './cover-wall';

/**
 * The header of a page that is about books: its words over a quiet wall of those books' covers.
 * The wall reaches from the top of the window to a little under the header and across the whole
 * window, the words stay in the page's column. Without books, or when the reader turned the
 * wall off, only the words are left.
 */
@Component({
  selector: 'bb-page-head',
  imports: [CoverWall],
  template: `
    @if (look.wall() !== 'off' && books().length) {
      <bb-cover-wall [books]="books()" />
    }
    <ng-content />
  `,
  styles: `
    :host {
      position: relative;
      isolation: isolate;
      display: block;
    }
    /* clear under the words on the left, fading out towards the page below */
    bb-cover-wall {
      position: absolute;
      top: calc(-1 * var(--bb-page-top));
      /* as far as the tabs below, never behind them */
      bottom: -34px;
      left: calc(50% - 50vw);
      z-index: -1;
      width: 100vw;
      opacity: var(--bb-wall-strength);
      mask:
        linear-gradient(90deg, transparent 30%, #000 74%),
        linear-gradient(180deg, #000 52%, transparent);
      mask-composite: intersect;
    }
    /* narrow screens: the words cross the whole width, so the wall stands well back */
    @media (max-width: 860px) {
      bb-cover-wall {
        opacity: calc(var(--bb-wall-strength) * 0.42);
        mask: linear-gradient(180deg, #000 30%, transparent);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHead {
  protected readonly look = inject(Look);

  readonly books = input.required<readonly WallBook[]>();
}

const WALL = 24;

/**
 * The covers behind the header of a page with one list: the first ones the list showed. A
 * filter, another order or another tab leaves them as they are; another owner (`of`, e.g. the
 * next reader's profile) starts over.
 */
export function firstShown<T extends WallBook>(
  books: () => readonly T[],
  of: () => unknown = () => null,
): Signal<readonly T[]> {
  return linkedSignal<{ books: readonly T[]; of: unknown }, readonly T[]>({
    source: () => ({ books: books(), of: of() }),
    computation: (now, previous) =>
      previous?.value.length && previous.source.of === now.of
        ? previous.value
        : now.books.slice(0, WALL),
  });
}

/** The same book often stands on several readers' shelves; the wall shows it once. */
export function uniqueBooks<T extends { id: string }>(books: readonly T[]): T[] {
  return [...new Map(books.map((book) => [book.id, book])).values()];
}
