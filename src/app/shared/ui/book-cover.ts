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

import { type ColoredBook, bookColors } from './book-colors';
import { CoverReveal } from './cover-reveal';

export interface CoverBook extends ColoredBook {
  title: string;
  authors: string[];
  cover_url: string | null;
}

/**
 * A book's cover: drawn in the book's two colours with its title and author, and the real image
 * over it. The drawn cover is always there, so a slow, failed or missing image never leaves an
 * empty box.
 */
@Component({
  selector: 'bb-book-cover',
  template: `
    <span class="drawn"
      ><b>{{ book().title }}</b
      ><small>{{ book().authors[0] }}</small></span
    >
    @if (imageUrl(); as url) {
      <img
        [class.waiting]="waiting()"
        [attr.loading]="large() ? 'eager' : 'lazy'"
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

  protected readonly colors = computed(() => bookColors(this.book()));

  /**
   * True while the image is still loading: it stays transparent and fades in when its turn
   * comes (see CoverReveal). An image in the server's page, one that was already loaded when
   * the browser took over and one shown before during the visit are never transparent, so no
   * cover waits for JavaScript and none flashes.
   */
  protected readonly waiting = linkedSignal({
    source: () => this.book().cover_url,
    computation: () => false,
  });

  /** The image failed to load, or was Open Library's 1×1 "no cover" placeholder. */
  protected readonly broken = linkedSignal({
    source: () => this.book().cover_url,
    computation: () => false,
  });
  protected readonly imageUrl = computed(() => {
    const url = this.book().cover_url;
    if (!url || this.broken()) return null;
    return this.large() ? url : mediumCover(url);
  });

  protected readonly label = computed(
    () => $localize`:@@cover.label:Korica knjige ${this.book().title}:title:`,
  );

  constructor() {
    // an image from the server-rendered page may have finished before hydration added the
    // (load) and (error) listeners
    afterNextRender(() => {
      const img = this.host.querySelector('img');
      if (!img) return;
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
  return url.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/[a-z]+\/[^/]+)-L\.jpg$/, '$1-M.jpg');
}
