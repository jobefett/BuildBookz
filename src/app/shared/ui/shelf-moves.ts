import { Directive, ElementRef, afterNextRender, inject, signal } from '@angular/core';

/**
 * What every shelf of spines can do, big or in miniature. The arrow keys, Home and End move
 * along it; the cover that comes out above a book (`.peek`) stays on the screen; on a touch
 * screen the first tap takes a book off the shelf (`up`) and the second one opens it. Books are
 * links inside elements with `data-book="<id>"`.
 */
@Directive({ host: { '(keydown)': 'onKey($event)', '(focusin)': 'onFocus($event)' } })
export class ShelfMoves {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** The book taken off the shelf by a tap. */
  readonly up = signal<string | null>(null);
  /** The book that last had the keyboard focus. */
  readonly current = signal<string | null>(null);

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
          const id = (touch && bookOf(event.target)) || null;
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
    const cover = slot.querySelector<HTMLElement>('.peek')?.offsetWidth ?? 0;
    const reach = cover / 2 + 8;
    const limit = this.host.ownerDocument.documentElement.clientWidth - reach;
    const shift = Math.max(reach, Math.min(limit, centre)) - centre;
    slot.style.setProperty('--shift', `${Math.round(shift)}px`);
  }

  protected onFocus(event: FocusEvent): void {
    const id = bookOf(event.target);
    if (id) this.current.set(id);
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

function bookOf(target: EventTarget | null): string | undefined {
  return (target as Element).closest<HTMLElement>('[data-book]')?.dataset['book'];
}
