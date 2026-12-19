import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { spineLook } from './book-colors';
import { BookCover } from './book-cover';
import type { BookItem } from './book-list';

/** The width of the cover above a raised book (see .peek in the styles). */
const PEEK_WIDTH = 96;

/**
 * The view "Polica": spines on a shelf, in the colours of their covers and as wide as the books
 * are thick. Hover or focus pulls a book up and its cover comes out above it; the arrow keys,
 * Home and End move along the shelf. On a touch screen the first tap takes the book off the
 * shelf and the second one opens it.
 */
@Component({
  selector: 'bb-book-shelf',
  imports: [RouterLink, BookCover],
  template: `
    <ul [attr.aria-label]="label()">
      @for (spine of spines(); track spine.book.id) {
        <li
          [class.up]="up() === spine.book.id || lit() === spine.book.id"
          [attr.data-book]="spine.book.id"
        >
          <a
            class="spine"
            [routerLink]="['/books', spine.book.slug]"
            [style.--c1]="spine.look.c1"
            [style.--on]="spine.look.on"
            [style.--band]="spine.look.band"
            [style.--w.px]="spine.look.width"
            [style.--h.px]="spine.look.height"
          >
            <span class="sr-only">{{ spine.book.title }}, {{ spine.book.authors.join(', ') }}</span>
            <span class="title" [class.two]="spine.look.width >= 38" aria-hidden="true">{{
              spine.book.title
            }}</span>
            <span class="author" [class.long]="spine.surname.length > 8" aria-hidden="true">{{
              spine.surname
            }}</span>
            <span class="peek" aria-hidden="true"
              ><bb-book-cover [book]="spine.book" decorative
            /></span>
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './book-shelf.css',
  host: { '(keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookShelf {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly items = input.required<readonly BookItem[]>();
  readonly label = input.required<string>();
  readonly lit = input<string | null>(null);

  /** The book taken off the shelf by a tap. */
  protected readonly up = signal<string | null>(null);

  protected readonly spines = computed(() =>
    this.items().map(({ book }) => ({
      book,
      look: spineLook(book),
      surname: (book.authors[0] ?? '').split(' ').at(-1) ?? '',
    })),
  );

  constructor() {
    afterNextRender(() => {
      let touch = false;
      this.host.addEventListener('pointerdown', (event) => {
        touch = event.pointerType === 'touch';
      });
      for (const type of ['pointerover', 'focusin'] as const) {
        this.host.addEventListener(type, (event) => this.keepOnScreen(event.target as Element));
      }
      // before the link's own click handler
      this.host.addEventListener(
        'click',
        (event) => {
          const slot = touch && (event.target as Element).closest<HTMLElement>('[data-book]');
          const id = (slot && slot.dataset['book']) || null;
          if (id && this.up() !== id) {
            event.preventDefault();
            event.stopPropagation();
          }
          this.up.set(id);
        },
        { capture: true },
      );
    });
  }

  /** The cover of a book at the edge of the screen moves in, so that all of it is seen. */
  private keepOnScreen(target: Element): void {
    const slot = target.closest<HTMLElement>('[data-book]');
    if (!slot) return;
    const { left, width } = slot.getBoundingClientRect();
    const centre = left + width / 2;
    const reach = PEEK_WIDTH / 2 + 8;
    const limit = this.host.ownerDocument.documentElement.clientWidth - reach;
    const shift = Math.max(reach, Math.min(limit, centre)) - centre;
    slot.style.setProperty('--shift', `${Math.round(shift)}px`);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const links = [...this.host.querySelectorAll('a')];
    const at = links.indexOf(event.target as HTMLAnchorElement);
    if (at < 0) return;
    const next = {
      ArrowLeft: Math.max(0, at - 1),
      ArrowRight: Math.min(links.length - 1, at + 1),
      Home: 0,
      End: links.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    links[next].focus();
  }
}
