import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { AppSettled } from '../../core/data/settled';
import { onReturn } from '../../core/layout/kept-pages';
import { Look } from '../../core/theme/look';
import { CoverReveal } from './cover-reveal';
import { DrawnCover, type DrawnBook, mediumCover } from './drawn-cover';

export type WallBook = DrawnBook;

/** Covers in one row; enough for a screen 3000 px wide. The row is drawn twice (see below). */
const ROW = 24;
/** From this many books with a cover image, books without one stay off the wall. */
const ENOUGH = 6;
/** The covers themselves, without the pictures some drawn covers borrow. */
const IMAGES = '.track > span > img';

/**
 * A wall of covers that drifts slowly behind a page's header: two or three tilted rows, each in
 * its own direction. Decoration only. Every row holds its covers twice and moves by half its
 * width, so it goes round without a seam. It stands still when the reader chose that in the
 * settings or turned animations off. Each image fades in over the drawn cover once it is there.
 */
@Component({
  selector: 'bb-cover-wall',
  imports: [DrawnCover],
  template: `
    <div class="wall">
      @for (row of wall(); track $index) {
        <div class="row">
          <div class="track">
            @for (book of row; track $index) {
              <span>
                <bb-drawn-cover [book]="book" />
                @if (book.url; as url) {
                  <!-- lazy: the covers of the list below come first, also on a slow connection -->
                  <img [src]="url" alt="" loading="lazy" decoding="async" fetchpriority="low" />
                }
              </span>
            }
          </div>
        </div>
      }
    </div>
  `,
  styleUrl: './cover-wall.css',
  host: {
    'aria-hidden': 'true',
    '[class.still]': "look.wall() !== 'moving'",
    '[style.--now]': 'now()',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CoverWall {
  protected readonly look = inject(Look);
  private readonly covers = inject(CoverReveal);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly books = input.required<readonly WallBook[]>();
  readonly rows = input(2);

  protected readonly wall = computed(() => {
    const pictured = this.books().filter((book) => book.cover_url);
    const covers = (pictured.length >= ENOUGH ? pictured : this.books()).map((book) => ({
      ...book,
      url: book.cover_url && mediumCover(book.cover_url),
    }));
    if (!covers.length) return [];
    return Array.from({ length: this.rows() }, (_, row) => {
      // every row starts with other books
      const first = Math.ceil((covers.length / 3) * row);
      const line = Array.from({ length: ROW }, (_, i) => covers[(first + i) % covers.length]);
      return [...line, ...line];
    });
  });

  /**
   * Opening another page must not start the wall from the beginning again, so the animation
   * begins as far along as the visit is long. Not on the server's page, where it starts at 0.
   */
  protected readonly now = signal(inject(AppSettled).settled() ? sinceStart() : null);

  constructor() {
    onReturn(() => this.now.set(sinceStart()));
    // `load` does not bubble, so the wall listens on the way down, once for all its images
    afterNextRender(() => this.host.addEventListener('load', (event) => this.onLoad(event), true));
    // An image still on its way stays transparent until it has loaded. One that was there when
    // the browser took the page over, or was shown before during the visit, never hides.
    afterRenderEffect(() => {
      this.wall();
      for (const image of this.host.querySelectorAll<HTMLImageElement>(IMAGES)) {
        image.classList.toggle('waiting', !image.complete && !this.covers.wasShown(image.src));
      }
    });
  }

  private onLoad(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (!image.matches(IMAGES)) return;
    // Open Library answers with a 1×1 image when it has no cover: the drawn one stays
    if (image.naturalWidth <= 1) return;
    this.covers.shown(image.src);
    image.classList.remove('waiting');
  }
}

function sinceStart(): string {
  return `-${(performance.now() / 1000).toFixed(1)}s`;
}
