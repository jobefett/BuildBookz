import { DOCUMENT, Injectable, inject } from '@angular/core';

/** The light stays a moment after the pointer leaves a book, so moving between books is calm. */
const LINGER_MS = 350;

/**
 * The light of the room behind the page (`body::before` in styles.css). At rest it is the
 * palette's accent, on a book's own page the book's colour; a book under the pointer or the
 * keyboard focus gives it its own colour for that moment.
 */
@Injectable({ providedIn: 'root' })
export class RoomLight {
  private readonly body = inject(DOCUMENT).body;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private base: string | null = null;

  shine(colour: string): void {
    clearTimeout(this.timer);
    this.body.style.setProperty('--bb-room', colour);
  }

  rest(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.settle(), LINGER_MS);
  }

  /** The colour of a whole page (a book's), or null when the reader leaves it. */
  page(colour: string | null): void {
    clearTimeout(this.timer);
    this.base = colour;
    this.settle();
  }

  private settle(): void {
    if (this.base) this.body.style.setProperty('--bb-room', this.base);
    else this.body.style.removeProperty('--bb-room');
  }
}
