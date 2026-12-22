import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  input,
} from '@angular/core';

import { type ColoredBook, bookColors, legibleColors, shadeOver } from './book-colors';
import { drawingOf } from './book-drawing';

export interface DrawnBook extends ColoredBook {
  title: string;
  authors: readonly string[];
  cover_url: string | null;
}

/**
 * The cover drawn in the book's two colours with its title and author, filling the box it is in;
 * used under every cover in the lists and on the wall behind the headers. An edition without a
 * picture also has its publisher and year on it, over
 *  - the picture of another edition, blurred until only its colours are left; or that picture as
 *    it is, cut by the book's own title, when the reader who described the edition chose it;
 *  - a motif of its genre, when no edition has a picture.
 */
@Component({
  selector: 'bb-drawn-cover',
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
  `,
  styleUrl: './drawn-cover.css',
  host: {
    '[style.--c1]': 'colors().c1',
    '[style.--c2]': 'colors().c2',
    '[style.--on]': 'colors().on',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DrawnCover {
  readonly book = input.required<DrawnBook>();
  /** On a big cover (the book page) a borrowed picture is shown in its large size. */
  readonly large = input(false, { transform: booleanAttribute });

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
