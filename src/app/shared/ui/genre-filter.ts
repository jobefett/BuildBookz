import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronDown, LucideX } from '@lucide/angular';

import type { GenreCount } from '../../core/books/books';
import { genreLabel } from '../../core/books/genres';
import { DROPDOWN } from './dropdown';

/**
 * One button with the chosen genre ("Žanr: Svi ▾") that opens a panel with every genre of the
 * list and its number of books; × next to it takes the choice off. The choice lives in the
 * address (`?genre=`), so every genre is a link and the other parameters stay.
 */
@Component({
  selector: 'bb-genre-filter',
  imports: [RouterLink, DROPDOWN, LucideChevronDown, LucideX],
  template: `
    <div bbDropdown #dd="bbDropdown">
      <button #button type="button" class="button" bbDropdownTrigger>
        <span class="name"
          ><span class="pre" i18n="@@genreFilter.label">Žanr:</span>&ngsp;<b>{{
            value() ? label(value()!) : all
          }}</b></span
        >
        <svg lucideChevronDown class="chev" aria-hidden="true"></svg>
      </button>
      <nav bbDropdownPanel i18n-aria-label="@@catalogue.genres" aria-label="Žanrovi">
        <a
          [routerLink]="[]"
          [queryParams]="{ genre: null }"
          queryParamsHandling="merge"
          [attr.aria-current]="value() ? null : 'true'"
          (click)="dd.close(true)"
          >{{ all }} <small>{{ total() }}</small></a
        >
        @for (item of genres(); track item.genre) {
          <a
            [routerLink]="[]"
            [queryParams]="{ genre: item.genre }"
            queryParamsHandling="merge"
            [attr.aria-current]="value() === item.genre ? 'true' : null"
            (click)="dd.close(true)"
            >{{ label(item.genre) }} <small>{{ item.book_count }}</small></a
          >
        }
      </nav>
    </div>
    @if (value(); as genre) {
      <a
        class="clear"
        [routerLink]="[]"
        [queryParams]="{ genre: null }"
        queryParamsHandling="merge"
        (click)="button.focus()"
        [attr.aria-label]="clearLabel(genre)"
      >
        <svg lucideX class="size-4" aria-hidden="true"></svg>
      </a>
    }
  `,
  styleUrl: './genre-filter.css',
  host: { '[class.on]': '!!value()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GenreFilter {
  /** Every genre of the list, with its number of books. */
  readonly genres = input.required<readonly GenreCount[]>();
  /** The number of books in the whole list. */
  readonly total = input.required<number>();
  /** The chosen genre's id, or null for all. */
  readonly value = input<string | null>(null);

  protected readonly all = $localize`:@@genreFilter.all:Svi`;
  protected readonly label = genreLabel;

  protected clearLabel(genre: string): string {
    return $localize`:@@genreFilter.clear:Ukloni žanr ${genreLabel(genre)}:genre:`;
  }
}
