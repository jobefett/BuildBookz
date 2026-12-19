import { DOCUMENT, Injectable, inject } from '@angular/core';

interface Arrival {
  image: HTMLElement;
  show: () => void;
}

/** Images that arrive within this time fade in together, in the order of the page. */
const GATHER_MS = 120;
const STEP_MS = 60;
const LONGEST_MS = 900;

/**
 * Cover images fade in over the drawn covers one after another, in the order of the page, and
 * not in the order the network delivered them. An image already shown during the visit appears
 * at once, so going back or changing the view never flashes.
 */
@Injectable({ providedIn: 'root' })
export class CoverReveal {
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly seen = new Set<string>();
  private arrivals: Arrival[] = [];

  wasShown(url: string): boolean {
    return this.seen.has(url);
  }

  shown(url: string): void {
    this.seen.add(url);
  }

  /** The image has loaded: `show` is called when its turn comes. */
  arrived(url: string, image: HTMLElement, show: () => void): void {
    this.seen.add(url);
    if (this.view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      show();
      return;
    }
    this.arrivals.push({ image, show });
    if (this.arrivals.length === 1) setTimeout(() => this.showAll(), GATHER_MS);
  }

  private showAll(): void {
    const inOrder = this.arrivals.sort((a, b) =>
      a.image.compareDocumentPosition(b.image) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
    );
    this.arrivals = [];
    inOrder.forEach(({ show }, i) => setTimeout(show, Math.min(i * STEP_MS, LONGEST_MS)));
  }
}
