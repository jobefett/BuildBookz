import { DOCUMENT, Injectable, inject } from '@angular/core';

/** The light stays a moment after the pointer leaves a book, so moving between books is calm. */
const LINGER_MS = 350;

/**
 * The light of the room behind the page (`body::before` in styles.css). At rest it is the
 * palette's accent; a book under the pointer or the keyboard focus gives it its own colour.
 */
@Injectable({ providedIn: 'root' })
export class RoomLight {
  private readonly body = inject(DOCUMENT).body;
  private timer: ReturnType<typeof setTimeout> | undefined;

  shine(colour: string): void {
    clearTimeout(this.timer);
    this.body.style.setProperty('--bb-room', colour);
  }

  rest(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.body.style.removeProperty('--bb-room'), LINGER_MS);
  }
}
