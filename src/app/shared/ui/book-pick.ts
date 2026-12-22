import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { LucideSearch } from '@lucide/angular';

import { conditionLabel } from '../../core/books/condition-labels';
import type { OwnBook } from '../../core/social/trades';
import { bookColors } from './book-colors';

/** A part of the list with its own heading ("Za razmenu", "Ostale tvoje knjige"). */
export interface BookGroup {
  label: string;
  books: OwnBook[];
}

/** From this many books on, the list scrolls and has a search field. */
const LONG = 6;

/** Lower case and without accents, so "zlocin" finds "Zločin". */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'dj').toLowerCase();
}

/**
 * Choose one book from a reader's shelf: radio buttons with the cover, title, authors and what
 * the copy is like, in groups. A long list scrolls and can be searched by title or author.
 */
@Component({
  selector: 'bb-book-pick',
  imports: [LucideSearch],
  template: `
    <fieldset [attr.aria-describedby]="error() ? 'book-pick-error' : null">
      <legend>{{ legend() }}</legend>
      @if (long()) {
        <label class="filter">
          <svg lucideSearch class="size-4" aria-hidden="true"></svg>
          <input
            type="search"
            [value]="query()"
            (input)="query.set($any($event.target).value)"
            i18n-placeholder="@@bookPick.search"
            placeholder="Potraži po naslovu ili piscu"
            i18n-aria-label="@@bookPick.searchLabel"
            aria-label="Potraži knjigu"
          />
        </label>
      }
      <div class="list" [class.long]="long()">
        @for (group of shown(); track group.label) {
          <div role="group" [attr.aria-label]="group.label || null">
            @if (group.label && groups().length > 1) {
              <p class="group" aria-hidden="true">{{ group.label }}</p>
            }
            @for (book of group.books; track book.id) {
              <label class="book">
                <input
                  type="radio"
                  name="book"
                  [id]="'book-' + book.id"
                  [value]="book.id"
                  [checked]="value() === book.id"
                  (change)="value.set(book.id)"
                />
                <span class="thumb" aria-hidden="true" [style.--c1]="color(book)">
                  @if (book.cover_url) {
                    <img [src]="book.cover_url" alt="" loading="lazy" decoding="async" />
                  }
                </span>
                <span class="min-w-0">
                  <b>{{ book.title }}</b>
                  <small
                    >{{ book.authors.join(', ')
                    }}{{ book.edition ? ' · ' + book.edition : '' }}</small
                  >
                </span>
                <span class="cond" [attr.data-condition]="book.condition ?? 'none'">
                  @if (book.condition) {
                    {{ label(book.condition) }}
                  } @else {
                    <ng-container i18n="@@condition.none">Stanje nije navedeno</ng-container>
                  }
                </span>
              </label>
            }
          </div>
        } @empty {
          <p class="none" i18n="@@bookPick.noMatch">Nijedna knjiga ne odgovara pretrazi.</p>
        }
      </div>
      @if (error(); as message) {
        <p id="book-pick-error" class="error" role="alert">{{ message }}</p>
      }
    </fieldset>
  `,
  styles: `
    fieldset {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    legend {
      margin-bottom: 8px;
      font-weight: 600;
    }
    .filter {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 12px;
      border: 1px solid var(--bb-line-2);
      border-radius: var(--bb-radius);
      background: var(--bb-surface);
      color: var(--bb-muted);
    }
    .filter:focus-within {
      border-color: var(--bb-accent-text);
      box-shadow: 0 0 0 1px var(--bb-accent-text);
    }
    .filter input {
      flex: 1;
      min-width: 0;
      height: 40px;
      border: 0;
      background: transparent;
      color: var(--bb-ink);
      font: inherit;
      font-size: 15px;
      outline: none;
    }
    .list,
    [role='group'] {
      display: grid;
      gap: 8px;
    }
    .list.long {
      max-height: 280px;
      overflow: auto;
      padding: 2px 6px 2px 2px;
      overscroll-behavior: contain;
    }
    .group {
      margin: 6px 0 0;
      color: var(--bb-muted);
      font-size: 12px;
      font-weight: 600;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
    .book {
      display: grid;
      grid-template-columns: 18px 36px minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
      padding: 9px 12px;
      border: 1px solid var(--bb-line);
      border-radius: var(--bb-radius);
      cursor: pointer;
    }
    .book:hover {
      border-color: var(--bb-line-2);
    }
    .book:has(:checked) {
      border-color: var(--bb-accent-text);
      box-shadow: inset 0 0 0 1px var(--bb-accent-text);
    }
    .book input {
      width: 18px;
      height: 18px;
      margin: 0;
      accent-color: var(--bb-accent-text);
    }
    .thumb {
      display: block;
      overflow: hidden;
      aspect-ratio: 2 / 3;
      border-radius: 3px;
      background: var(--c1);
      box-shadow: 0 1px 3px rgb(0 0 0 / 0.25);
    }
    .thumb img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .book b {
      display: block;
      overflow: hidden;
      font: 600 15.5px / 1.25 var(--font-voice);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .book small {
      display: block;
      overflow: hidden;
      color: var(--bb-muted);
      font-size: 13px;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .cond {
      padding: 3px 8px;
      border-radius: var(--bb-radius-xs);
      background: var(--bb-surface-2);
      color: var(--bb-ink-2);
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .cond[data-condition='none'] {
      background: transparent;
      color: var(--bb-muted);
      font-weight: 400;
    }
    .none {
      color: var(--bb-muted);
      font-size: 14px;
    }
    .error {
      color: var(--bb-danger);
      font-size: 14px;
      font-weight: 500;
    }
    @media (max-width: 480px) {
      .book {
        grid-template-columns: 18px 32px minmax(0, 1fr);
      }
      .cond {
        grid-column: 3;
        justify-self: start;
      }
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookPick {
  readonly legend = input.required<string>();
  readonly groups = input.required<readonly BookGroup[]>();
  /** The id of the chosen book. */
  readonly value = model<string | null>(null);
  readonly error = input<string | null>(null);

  protected readonly query = signal('');
  protected readonly long = computed(
    () => this.groups().reduce((sum, group) => sum + group.books.length, 0) > LONG,
  );
  /** The groups with the books the search finds; a group without any is left out. */
  protected readonly shown = computed(() => {
    const words = plain(this.query()).split(/\s+/).filter(Boolean);
    if (!words.length) return this.groups().filter((group) => group.books.length);
    return this.groups()
      .map((group) => ({
        ...group,
        books: group.books.filter((book) => {
          const text = plain(`${book.title} ${book.authors.join(' ')}`);
          return words.every((word) => text.includes(word));
        }),
      }))
      .filter((group) => group.books.length);
  });

  protected readonly label = conditionLabel;

  protected color(book: OwnBook): string {
    return bookColors(book).c1;
  }
}
