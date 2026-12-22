import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import { type ColoredBook, bookColors, legibleColors, shadeOver } from './book-colors';
import { drawingOf } from './book-drawing';
import { BookFlight } from './book-flight';
import { CoverReveal } from './cover-reveal';

export interface CoverBook extends ColoredBook {
  title: string;
  authors: string[];
  cover_url: string | null;
}

/**
 * A book's cover: drawn in the book's two colours with its title and author, and the real image
 * over it. The drawn cover is always there, so a slow, failed or missing image never leaves an
 * empty box. An edition without a picture also has its publisher and year on the drawn cover, over
 *  - the picture of another edition, blurred until only its colours are left; or that picture as
 *    it is, cut by the book's own title, when the reader who described the edition chose it;
 *  - a motif of its genre, when no edition has a picture.
 */
@Component({
  selector: 'bb-book-cover',
  template: `
    @let picture = drawing();
    <span
      class="drawn"
      [class.veiled]="picture?.other && !picture?.cut"
      [class.cut]="picture?.cut"
      [style.--shade]="shade()"
    >
      @if (picture?.other) {
        <img class="other" [src]="otherUrl()" alt="" loading="lazy" decoding="async" />
      } @else if (picture) {
        <svg
          viewBox="0 0 100 150"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          [class.flipped]="picture.flipped"
        >
          <path class="lines" [attr.d]="picture.motif.lines" />
          <path class="solid" [attr.d]="picture.motif.solid ?? ''" />
        </svg>
      }
      <b>{{ book().title }}</b>
      <span
        ><small class="author">{{ book().authors[0] }}</small>
        @if (picture?.edition; as edition) {
          <small class="edition">{{ edition }}</small>
        }
      </span>
    </span>
    @if (firstUrl(); as url) {
      <img [src]="url" alt="" decoding="sync" />
    }
    @if (imageUrl(); as url) {
      <img
        [class.waiting]="waiting()"
        [attr.loading]="large() || soon() ? 'eager' : 'lazy'"
        [attr.fetchpriority]="large() || soon() ? 'high' : null"
        [src]="url"
        alt=""
        decoding="async"
        (error)="broken.set(true)"
        (load)="onLoad($event)"
      />
    }
  `,
  styleUrl: './book-cover.css',
  host: {
    '[style.--c1]': 'colors().c1',
    '[style.--c2]': 'colors().c2',
    '[style.--on]': 'colors().on',
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : label()',
    '[attr.aria-hidden]': 'decorative() || null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookCover {
  private readonly covers = inject(CoverReveal);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly book = input.required<CoverBook>();
  /** Next to the title (in a row or a link) the cover adds nothing for screen readers. */
  readonly decorative = input(false, { transform: booleanAttribute });
  /** A big cover (the book page): Open Library's large image instead of the medium one. */
  readonly large = input(false, { transform: booleanAttribute });

  /** Among the first books of a page: its image does not wait until it is scrolled into view. */
  readonly soon = input(false, { transform: booleanAttribute });

  protected readonly drawing = computed(() => drawingOf(this.book()));
  protected readonly colors = computed(() => {
    const colors = bookColors(this.book());
    return this.drawing()?.cut ? legibleColors(colors) : colors;
  });
  /** The borrowed picture: blurred, the smallest one does. */
  protected readonly otherUrl = computed(() => {
    const { other, cut } = this.drawing() ?? {};
    if (!other || (cut && this.large())) return other;
    return cut ? mediumCover(other) : smallCover(other);
  });
  protected readonly shade = computed(() => {
    const picture = this.drawing();
    return picture?.other && !picture.cut ? `${Math.round(shadeOver(this.colors()) * 100)}%` : null;
  });
  /** A signal of its own: new data about the same book does not start its image over. */
  private readonly url = computed(() => this.book().cover_url);

  /**
   * True while the image is still loading: it stays transparent and fades in when its turn
   * comes (see CoverReveal). An image in the server's page, one that was already loaded when
   * the browser took over and one shown before during the visit are never transparent, so no
   * cover waits for JavaScript and none flashes.
   */
  protected readonly waiting = linkedSignal({
    source: this.url,
    computation: () => false,
  });

  /** The image failed to load, or was Open Library's 1×1 "no cover" placeholder. */
  protected readonly broken = linkedSignal({
    source: this.url,
    computation: () => false,
  });
  protected readonly imageUrl = computed(() => {
    const url = this.url();
    if (!url || this.broken()) return null;
    return this.large() ? url : mediumCover(url);
  });
  /** Under a large image that still loads: the smaller one, if a list already showed it. */
  protected readonly firstUrl = computed(() => {
    const url = this.url();
    if (!url || !this.large() || this.broken()) return null;
    const medium = mediumCover(url);
    return medium !== url && this.covers.wasShown(medium) ? medium : null;
  });

  protected readonly label = computed(
    () => $localize`:@@cover.label:Korica knjige ${this.book().title}:title:`,
  );

  constructor() {
    inject(BookFlight).register(this.host, this.book);
    // an image from the server-rendered page may have finished before hydration added the
    // (load) and (error) listeners
    afterNextRender(() => {
      const img = this.host.querySelector<HTMLImageElement>('img:last-of-type');
      if (!img || !this.imageUrl()) return;
      if (img.complete) this.check(img);
      else if (!this.covers.wasShown(img.src)) this.waiting.set(true);
    });
  }

  protected onLoad(event: Event): void {
    const img = event.target as HTMLImageElement;
    this.check(img);
    if (this.waiting()) this.covers.arrived(img.src, img, () => this.waiting.set(false));
  }

  private check(img: HTMLImageElement): void {
    if (img.naturalWidth <= 1) this.broken.set(true);
    else if (!this.waiting()) this.covers.shown(img.src);
  }
}

/**
 * Open Library covers come in S, M (about 180 px wide) and L (about 500 px). The catalogue
 * stores L; lists and rows only need M, which loads much faster.
 */
export function mediumCover(url: string): string {
  return url.replace(LARGE, '$1-M.jpg');
}

/** About 40 px wide. */
const smallCover = (url: string) => url.replace(LARGE, '$1-S.jpg');
const LARGE = /^(https:\/\/covers\.openlibrary\.org\/b\/[a-z]+\/[^/]+)-L\.jpg$/;
