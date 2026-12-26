import type { DestroyRef } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { DIALOG_DATA, type Dialog, DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';

import { Books, type LookupHit } from '../../core/books/books';
import { genreLabel } from '../../core/books/genres';
import { LookupProblem, tooManyOf } from '../../core/books/lookup-problem';
import { BookCover, type CoverBook } from '../../shared/ui/book-cover';
import { Skeleton } from '../../shared/ui/skeleton';

export interface BookInfoData {
  hit: LookupHit;
  cover: CoverBook;
}

/** What the reader wants with the book: have it, wish for it, or see its editions. */
export type BookInfoChoice = 'owned' | 'wishlist' | 'editions';

/**
 * What Open Library says about a book nobody has here. Looking stores nothing: the book comes
 * into our catalogue only when a reader puts it on their shelf or wishes for it. The buttons only
 * close the dialog; the page does the rest, as with the buttons next to the result.
 */
@Component({
  selector: 'app-book-info-dialog',
  imports: [BookCover, LucideX, Skeleton],
  template: `
    <button
      type="button"
      class="bb-icon-btn close"
      (click)="ref.close()"
      i18n-aria-label="@@dialog.close"
      aria-label="Zatvori"
    >
      <svg lucideX class="size-5" aria-hidden="true"></svg>
    </button>
    <div class="book" tabindex="0" role="region" aria-labelledby="info-title">
      <bb-book-cover [book]="cover()" decorative />
      <div class="text">
        <h2 id="info-title">{{ data.hit.title }}</h2>
        <p class="who">{{ data.hit.authors.join(', ') }}</p>
        @if (data.hit.original_title; as title) {
          <p class="facts" i18n="@@bookInfo.alsoKnownAs">Poznato i kao {{ title }}</p>
        }
        <p class="facts">
          @if (data.hit.first_year; as year) {
            <ng-container i18n="@@edition.firstPublished"
              >Prvi put objavljeno {{ year }}.</ng-container
            >&ngsp;
          }
          @if (data.hit.editions; as count) {
            <ng-container i18n="@@bookInfo.editions"
              >{{ count }}
              {count, plural, one {izdanje} few {izdanja} other {izdanja}}
              u Open Library.</ng-container
            >
          }
        </p>
        @if (genres(); as genres) {
          <p class="facts">{{ genres }}</p>
        }
        @if (previewOf.isLoading()) {
          <bb-skeleton kind="text" [rows]="4" />
        } @else if (tooMany(); as text) {
          <p class="bb-notice" data-tone="error">{{ text }}</p>
        } @else if (previewOf.error()) {
          <p class="bb-notice" data-tone="error" i18n="@@bookInfo.unavailable">
            Open Library trenutno ne odgovara, pa opis ne vidiš.
          </p>
        } @else if (preview()?.description; as description) {
          <!-- mostly in English, or in the language of the original, whatever the site's is -->
          <details>
            <summary i18n="@@bookInfo.description">Originalni opis</summary>
            <p class="facts" i18n="@@bookInfo.description.note">
              Iz Open Library, na jeziku na kom je tamo napisan.
            </p>
            <p class="about">{{ description }}</p>
          </details>
        } @else {
          <p class="facts" i18n="@@bookInfo.noDescription">Open Library nema opis ove knjige.</p>
        }
        <a class="bb-link" [href]="address" target="_blank" rel="noopener">
          <ng-container i18n="@@bookInfo.source">Više na Open Library</ng-container>
          <span class="sr-only" i18n="@@bookInfo.newTab">(otvara se u novoj kartici)</span>
        </a>
      </div>
    </div>
    <div class="foot">
      <p i18n="@@bookInfo.note">
        Ovu knjigu još niko ovde nema. U katalog ulazi tek kad je neko stavi na svoju policu.
      </p>
      <div class="acts">
        <button
          type="button"
          class="bb-btn bb-btn-primary"
          (click)="ref.close('owned')"
          i18n="@@shelfActions.own"
        >
          U biblioteku
        </button>
        <button
          type="button"
          class="bb-btn"
          (click)="ref.close('wishlist')"
          i18n="@@shelfActions.wish"
        >
          Želim
        </button>
        <button
          type="button"
          class="bb-btn bb-btn-ghost"
          (click)="ref.close('editions')"
          i18n="@@edition.title.look"
        >
          Sva izdanja
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      flex-direction: column;
      width: min(680px, calc(100vw - 24px));
      max-height: min(760px, calc(100dvh - 24px));
      padding: 0;
      overflow: hidden;
    }
    .close {
      position: absolute;
      z-index: 2;
      top: 16px;
      right: 16px;
      background: var(--bb-surface-2);
    }
    .book {
      display: grid;
      grid-template-columns: 168px minmax(0, 1fr);
      align-items: start;
      gap: 26px;
      min-height: 0;
      padding: 28px 28px 20px;
      overflow: auto;
      overscroll-behavior: contain;
    }
    .book:focus-visible {
      outline-offset: -3px;
    }
    h2 {
      padding-right: 44px;
      font: 600 27px/1.18 var(--font-voice);
      letter-spacing: -0.018em;
      overflow-wrap: break-word;
    }
    .who {
      margin: 6px 0 10px;
      font-size: 17px;
    }
    .facts {
      margin-top: 3px;
      color: var(--bb-muted);
      font-size: 14.5px;
      line-height: 1.5;
    }
    details,
    bb-skeleton,
    .bb-notice {
      display: block;
      margin-top: 16px;
    }
    summary {
      width: fit-content;
      font-size: 15.5px;
      font-weight: 600;
    }
    summary::marker {
      color: var(--bb-accent-text);
    }
    summary:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .about {
      margin-top: 10px;
      font: 400 16px/1.6 var(--font-voice);
      overflow-wrap: break-word;
    }
    .bb-link {
      display: inline-block;
      margin-top: 14px;
      font-size: 14.5px;
    }
    .foot {
      padding: 16px 28px 22px;
      border-top: 1px solid var(--bb-line);
    }
    .foot p {
      color: var(--bb-ink-2);
      font-size: 14.5px;
      line-height: 1.5;
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-top: 14px;
    }
    @media (max-width: 640px) {
      .book {
        grid-template-columns: 96px minmax(0, 1fr);
        gap: 16px;
        padding: 20px 16px 16px;
      }
      h2 {
        font-size: 22px;
      }
      :is(details, bb-skeleton, .bb-notice) {
        margin-left: -112px;
        padding-top: 4px;
      }
      .foot {
        padding: 14px 16px 16px;
      }
    }
  `,
  host: { class: 'bb-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookInfoDialog {
  protected readonly ref = inject<DialogRef<BookInfoChoice>>(DialogRef);
  protected readonly data = inject<BookInfoData>(DIALOG_DATA);
  private readonly books = inject(Books);

  protected readonly address = `https://openlibrary.org/${this.data.hit.id.endsWith('W') ? 'works' : 'books'}/${this.data.hit.id}`;

  protected readonly previewOf = resource({
    loader: async () => {
      const result = await this.books.preview(this.data.hit.id);
      if (!result.ok) throw new LookupProblem(result);
      return result.value;
    },
  });
  protected readonly tooMany = computed(() => tooManyOf(this.previewOf.error()));
  protected readonly preview = computed(() =>
    this.previewOf.hasValue() ? this.previewOf.value() : null,
  );
  protected readonly genres = computed(() =>
    (this.preview()?.genres ?? []).map(genreLabel).join(', '),
  );
  /** A picture the search did not know of is shown once it is there. */
  protected readonly cover = computed<CoverBook>(() => ({
    ...this.data.cover,
    cover_url: this.data.cover.cover_url ?? this.preview()?.cover_url ?? null,
  }));
}

/** Resolves to what the reader chose, or null when they only looked. */
export function openBookInfo(
  dialog: Dialog,
  page: DestroyRef,
  data: BookInfoData,
): Promise<BookInfoChoice | null> {
  if (page.destroyed || dialog.openDialogs.length) return Promise.resolve(null);
  const ref = dialog.open<BookInfoChoice, BookInfoData>(BookInfoDialog, {
    data,
    backdropClass: 'bb-backdrop',
    panelClass: 'bb-dialog-panel',
    ariaLabelledBy: 'info-title',
    autoFocus: 'dialog',
  });
  return new Promise((resolve) => ref.closed.subscribe((choice) => resolve(choice ?? null)));
}
