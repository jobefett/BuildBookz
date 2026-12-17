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

import { hashOf } from './hash';

export interface CoverBook {
  id: string;
  title: string;
  authors: string[];
  cover_url: string | null;
}

/**
 * Generated cover art (a gradient, a motif, title and author) for books without a cover image.
 * The palettes are illustration colours, like a picture, not UI colours.
 */
const PALETTES: readonly [string, string, string][] = [
  ['#e9b44c', '#c9772c', '#2b1d0e'],
  ['#2f4858', '#1b2a33', '#f2e6d0'],
  ['#9bc1bc', '#5c8d89', '#14261f'],
  ['#ed6a5a', '#b23a48', '#fff4ec'],
  ['#5d576b', '#353043', '#f4e9d8'],
  ['#f4f1bb', '#d8d29a', '#2f2a1d'],
  ['#36558f', '#1f2f57', '#f6f2e7'],
  ['#c3a29e', '#8c6a64', '#241614'],
];
const MOTIFS = ['sun', 'planet', 'eye', 'bridge', 'moon', 'mountain'] as const;

@Component({
  selector: 'bb-book-cover',
  template: `
    <!-- the drawn cover is always there: it shows while the image loads and when it fails -->
    <div
      class="relative size-full overflow-hidden"
      [style.background]="background()"
      [style.color]="palette()[2]"
    >
      <svg
        class="absolute inset-0 size-full"
        viewBox="0 0 100 150"
        fill="currentColor"
        aria-hidden="true"
      >
        @switch (motif()) {
          @case ('sun') {
            <path d="M0 122 Q25 112 50 120 T100 116 V150 H0Z" opacity=".55" />
            <circle cx="50" cy="100" r="20" />
            <path d="M0 132 Q30 124 60 131 T100 128 V150 H0Z" opacity=".8" />
          }
          @case ('planet') {
            <circle cx="50" cy="98" r="18" />
            <ellipse
              cx="50"
              cy="98"
              rx="34"
              ry="7"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              opacity=".8"
            />
            <circle cx="20" cy="60" r="1.2" />
            <circle cx="80" cy="70" r="1" />
          }
          @case ('eye') {
            <path d="M14 98 Q50 70 86 98 Q50 126 14 98Z" opacity=".35" />
            <circle cx="50" cy="98" r="13" />
          }
          @case ('bridge') {
            <path d="M0 110 H100 V114 H0Z" />
            <path
              d="M4 114 Q14 96 24 114 M28 114 Q38 92 48 114 M52 114 Q62 92 72 114 M76 114 Q86 96 96 114"
              fill="none"
              stroke="currentColor"
              stroke-width="3"
            />
          }
          @case ('moon') {
            <path d="M62 76 A24 24 0 1 0 62 120 A19 19 0 1 1 62 76Z" />
            <circle cx="24" cy="66" r="1.4" />
          }
          @default {
            <path d="M0 132 L30 88 L44 106 L64 72 L100 132Z" />
            <path d="M0 132 H100 V150 H0Z" opacity=".5" />
          }
        }
      </svg>
      <span
        class="absolute top-[9%] right-[6%] left-[8%] leading-[1.02] font-extrabold tracking-[0.01em] uppercase"
        [style.font-size]="titleSize()"
        >{{ book().title }}</span
      >
      <span
        class="absolute bottom-[5%] left-[8%] text-[7cqw] tracking-[0.08em] uppercase opacity-85"
        >{{ book().authors[0] }}</span
      >
    </div>
    @if (imageUrl(); as url) {
      <img
        class="absolute inset-0 block size-full object-cover"
        [class.opacity-0]="reveal() === 'waiting'"
        [class.bb-cover-fade]="reveal() === 'fading'"
        [src]="url"
        alt=""
        loading="lazy"
        (error)="broken.set(true)"
        (load)="onLoad($event)"
      />
    }
  `,
  host: {
    class:
      'relative block aspect-[2/3] shrink-0 overflow-hidden rounded-[2px_4px_4px_2px] @container',
    '[attr.role]': "decorative() ? null : 'img'",
    '[attr.aria-label]': 'decorative() ? null : label()',
    '[attr.aria-hidden]': 'decorative() || null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookCover {
  readonly book = input.required<CoverBook>();
  /** Next to the title (in a row or a link) the cover adds nothing for screen readers. */
  readonly decorative = input(false, { transform: booleanAttribute });
  /** A big cover (the book page): Open Library's large image instead of the medium one. */
  readonly large = input(false, { transform: booleanAttribute });

  /**
   * How the image appears over the drawn cover. `shown`: at once (the server's page, and an
   * image that was already loaded or cached when the browser took over); `waiting`: still
   * loading, kept transparent; `fading`: it arrived and fades in (220 ms, none with reduced
   * motion). So cached covers never fade on every visit, and no cover waits for JavaScript.
   */
  protected readonly reveal = linkedSignal<string | null, 'shown' | 'waiting' | 'fading'>({
    source: () => this.book().cover_url,
    computation: () => 'shown',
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

  private readonly hash = computed(() => hashOf(this.book().id));
  protected readonly palette = computed(() => PALETTES[this.hash() % PALETTES.length]);
  protected readonly motif = computed(() => MOTIFS[(this.hash() >>> 8) % MOTIFS.length]);
  protected readonly background = computed(() => {
    const [a, b] = this.palette();
    return `linear-gradient(170deg, ${a}, ${b})`;
  });
  protected readonly titleSize = computed(() => {
    const longest = Math.max(
      ...this.book()
        .title.split(' ')
        .map((word) => word.length),
    );
    return `${Math.min(13, 108 / longest).toFixed(1)}cqw`;
  });
  protected readonly label = computed(
    () => $localize`:@@cover.label:Korica knjige ${this.book().title}:title:`,
  );

  constructor() {
    // an image from the server-rendered page may have finished before hydration added the
    // (load) and (error) listeners
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    afterNextRender(() => {
      const img = host.nativeElement.querySelector('img');
      if (!img) return;
      if (img.complete) this.check(img);
      else this.reveal.set('waiting');
    });
  }

  protected onLoad(event: Event): void {
    this.check(event.target as HTMLImageElement);
    if (this.reveal() === 'waiting') this.reveal.set('fading');
  }

  private check(img: HTMLImageElement): void {
    if (img.naturalWidth <= 1) this.broken.set(true);
  }
}

/**
 * Open Library covers come in S, M (about 180 px wide) and L (about 500 px). The catalogue
 * stores L; lists and rows only need M, which loads much faster.
 */
export function mediumCover(url: string): string {
  return url.replace(/^(https:\/\/covers\.openlibrary\.org\/b\/[a-z]+\/[^/]+)-L\.jpg$/, '$1-M.jpg');
}
