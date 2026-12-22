import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { LucideBookPlus, LucideCheck, LucideHeart } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import type { LookupHit } from '../../core/books/books';
import { Shelf, type ShelfStatus } from '../../core/books/shelf';
import type { CoverBook } from './book-cover';
import { type ShelvedEdition, openEditionDialog } from './open-edition-dialog';
import { Toasts } from './toast';

/** The book the buttons act on: id null for a search hit that is not in the catalogue yet. */
export type ShelfActionBook = Omit<CoverBook, 'id'> & { id: string | null };

export interface ShelfActionChange {
  /** The edition on the shelf, which may be another one than the button's. */
  bookId: string;
  status: ShelfStatus;
  /** What the reader chose in the dialog. */
  edition?: ShelvedEdition;
}

/**
 * "U biblioteku" / "Želim" for one book in a list, so a reader can shelve several books
 * without opening each one. "U biblioteku" asks which edition the reader has (they may leave
 * that for later); a wish is for any edition. A book already owned shows a label; a wished-for
 * one can still be moved to the library. A guest is sent to sign-in. `resolve` stores a search
 * hit in the catalogue first (it shows its own message and returns null when that fails). The looks
 * `cover` (round buttons on a cover) and `row` (round buttons at the end of a line) show icons
 * only; the book's title is in every accessible name.
 */
@Component({
  selector: 'bb-shelf-actions',
  imports: [LucideBookPlus, LucideCheck, LucideHeart],
  template: `
    @let current = status();
    @if (current === 'owned') {
      <span class="state" i18n-title="@@shelfActions.owned" title="U biblioteci">
        <svg lucideCheck aria-hidden="true"></svg>
        <span [class.sr-only]="round()" i18n="@@shelfActions.owned">U biblioteci</span>
        <span class="sr-only">: {{ book().title }}</span>
      </span>
    } @else if (current !== undefined) {
      <button
        type="button"
        class="bb-btn bb-btn-sm"
        [disabled]="busy() !== null"
        [attr.aria-busy]="busy() === 'owned'"
        i18n-title="@@shelfActions.own.title"
        title="Dodaj u svoju biblioteku"
        (click)="put('owned')"
      >
        <svg lucideBookPlus aria-hidden="true"></svg>
        <span [class.sr-only]="round()" i18n="@@shelfActions.own">U biblioteku</span>
        <span class="sr-only">: {{ book().title }}</span>
      </button>
      @if (current === 'wishlist') {
        <span class="state" i18n-title="@@shelfActions.wished" title="Želiš">
          <svg lucideHeart aria-hidden="true"></svg>
          <span [class.sr-only]="round()" i18n="@@shelfActions.wished">Želiš</span>
          <span class="sr-only">: {{ book().title }}</span>
        </span>
      } @else {
        <button
          type="button"
          class="bb-btn bb-btn-sm"
          [disabled]="busy() !== null"
          [attr.aria-busy]="busy() === 'wishlist'"
          i18n-title="@@shelfActions.wish.title"
          title="Dodaj na listu želja"
          (click)="put('wishlist')"
        >
          <svg lucideHeart aria-hidden="true"></svg>
          <span [class.sr-only]="round()" i18n="@@shelfActions.wish">Želim</span>
          <span class="sr-only">: {{ book().title }}</span>
        </button>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    svg {
      width: 15px;
      height: 15px;
      flex: none;
    }
    .state {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 4px;
      font-size: 13px;
      color: var(--bb-accent-text);
      white-space: nowrap;
    }
    /* round icons: on a cover dark glass, at the end of a line an outline; filled = it is so */
    :host(.round) {
      flex-wrap: nowrap;
      gap: 6px;
    }
    :host(.round) :is(.bb-btn, .state) {
      display: grid;
      place-items: center;
      width: 34px;
      min-height: 34px;
      height: 34px;
      padding: 0;
      border: 1px solid var(--bb-line-2);
      border-radius: 50%;
      background: none;
      color: var(--bb-ink-2);
    }
    :host(.round) svg {
      width: 17px;
      height: 17px;
    }
    :host(.round) .bb-btn:hover {
      background: var(--bb-active);
    }
    :host(.cover) .bb-btn {
      border-color: rgb(255 255 255 / 0.22);
      background: rgb(10 14 26 / 0.72);
      backdrop-filter: blur(8px);
      color: #fff;
    }
    :host(.cover) .bb-btn:hover {
      background: rgb(10 14 26 / 0.9);
    }
    :host(.round) .state {
      border-color: transparent;
      background: var(--bb-accent-fill);
      color: var(--bb-accent-ink);
    }
  `,
  host: {
    '[class.round]': 'round()',
    '[class.cover]': "look() === 'cover'",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShelfActions {
  private readonly shelf = inject(Shelf);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly book = input.required<ShelfActionBook>();
  /** The reader's status: null when not on the shelf; nothing is shown while undefined. */
  readonly status = input<ShelfStatus | null | undefined>();
  readonly look = input<'text' | 'cover' | 'row'>('text');
  /** Icons only, with the label as tooltip and for screen readers. */
  protected readonly round = computed(() => this.look() !== 'text');
  /** The search hit the book was found by, when it came from outside. */
  readonly hit = input<LookupHit | null>(null);
  /** The title "Dodaj svoje izdanje" starts with. */
  readonly suggested = input<string | null>(null);
  /** The book was found by its ISBN, which says which edition the reader has. */
  readonly exact = input(false);
  /** Stores the search hit in the catalogue and returns its id (null: failed, already told). */
  readonly resolve = input<(() => Promise<string | null>) | null>(null);
  readonly changed = output<ShelfActionChange>();

  protected readonly busy = signal<ShelfStatus | null>(null);

  /** Also for a page that asks on the reader's behalf, as the dialog about a found book does. */
  async put(status: ShelfStatus): Promise<void> {
    if (this.busy()) return;
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: { next: this.router.url } });
      return;
    }
    // the button is not disabled meanwhile: it gets the focus back when the dialog closes
    if (status === 'owned' && !this.exact()) return this.ask();
    this.busy.set(status);
    try {
      await this.save(status);
    } finally {
      this.busy.set(null);
    }
  }

  /** "Koje izdanje imaš?": the dialog puts the copy on the shelf. */
  private async ask(): Promise<void> {
    const { id, ...book } = this.book();
    const hit = this.hit();
    const edition = await openEditionDialog(this.dialog, this.destroyRef, {
      mode: 'own',
      book: { ...book, id: id ?? hit?.id ?? '' },
      bookId: id,
      hit,
      suggested: this.suggested(),
    }).catch(() => null);
    if (edition) this.changed.emit({ bookId: edition.id, status: 'owned', edition });
  }

  private async save(status: ShelfStatus): Promise<void> {
    const id = this.book().id ?? (await this.resolve()?.()) ?? null;
    if (!id) {
      if (!this.resolve()) this.failed();
      return;
    }
    const result = await this.shelf.put(id, status, status === 'owned').catch(() => null);
    if (!result) {
      this.failed();
      return;
    }
    this.changed.emit({ bookId: id, status: result });
    this.toasts.show(
      result === 'owned'
        ? $localize`:@@book.toast.owned:„${this.book().title}:title:“ je na tvojoj polici`
        : $localize`:@@book.toast.wished:„${this.book().title}:title:“ je na listi želja, u bilo kom izdanju.`,
    );
  }

  private failed(): void {
    this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
  }
}
