import { ApplicationRef, DOCUMENT, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { NavigationCancel, NavigationError, Router, Scroll } from '@angular/router';

import { Look } from '../../core/theme/look';
import type { CoverBook } from './book-cover';

type KnownBook = CoverBook & { pages?: number | null };

/** The name the flying cover has for the browser while it moves (see ::view-transition-*). */
const NAME = 'bb-book';
/** The big book on its own page. */
const LANDING = '.bb-lands bb-book';
/** The old picture never stays longer than this, whatever happens to the new page. */
const LONGEST_WAIT_MS = 1200;

/**
 * A cover flies from the list it was clicked in to its place on the book page (a view
 * transition of the browser). The list already knows the cover, the title and the authors, so
 * the book page shows them at once and the rest when it arrives (`coming`). Going back to a list
 * or a book that was kept (see KeptPages), it flies to the place it came from (`back`).
 *
 * Nothing flies without a click on a book, with animations turned off, or in a browser that
 * cannot do it; the page then simply opens.
 */
@Injectable({ providedIn: 'root' })
export class BookFlight {
  private readonly document = inject(DOCUMENT);
  private readonly router = inject(Router);
  private readonly app = inject(ApplicationRef);
  private readonly look = inject(Look);
  private readonly books = new WeakMap<Element, () => KnownBook>();
  /** The link that was clicked last; null when the last click was on something else. */
  private clicked: HTMLAnchorElement | null = null;

  /**
   * The books in lists that were opened, by slug: where they land on the way back. The same book
   * may have been opened from several pages that wait.
   */
  private readonly left = new Map<string, WeakRef<HTMLElement>[]>();
  /** What moves in the flight that is running. */
  private moving: HTMLElement | null = null;
  private flight = 0;
  /** The browser has already moved the page itself (a swipe back on a phone). */
  private swiped = false;

  private image: HTMLImageElement | null = null;

  private readonly known = signal<{ slug: string; book: KnownBook } | null>(null);

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    // before the link itself hears the click (Enter on a link is a click too)
    this.document.addEventListener(
      'click',
      (event) => (this.clicked = (event.target as Element).closest?.('a') ?? null),
      { capture: true },
    );
    this.document.defaultView?.addEventListener(
      'popstate',
      (event) => (this.swiped = event.hasUAVisualTransition),
      { capture: true },
    );
  }

  /** Every cover says whose it is, so no list has to know about flights. */
  register(cover: Element, book: () => KnownBook): void {
    this.books.set(cover, book);
  }

  /** What is known about the book whose page is opening. */
  coming(slug: string): KnownBook | null {
    const known = this.known();
    return known?.slug === slug ? known.book : null;
  }

  /** Resolves when the new page may take the place of the old one. */
  async start(slug: string, page: () => Promise<unknown>): Promise<void> {
    const cover = this.coverOf(slug);
    const book = cover && this.books.get(cover)?.();
    this.known.set(book ? { slug, book } : null);
    if (!cover || !book) return;
    const book3d = cover.closest<HTMLElement>('bb-book') ?? cover;
    const before = (this.left.get(slug) ?? []).filter((place) => place.deref());
    this.left.set(slug, [...before, new WeakRef(book3d)]);
    if (!this.flies(cover)) return;
    // the page's code and the cover's image first: the old page must not freeze while they load
    const navigation = this.router.currentNavigation()?.id;
    const image = cover.querySelector('img');
    await Promise.all([page(), image?.complete ? this.keep(image.src) : null]);
    // meanwhile the reader may have chosen to go somewhere else
    if (this.router.currentNavigation()?.id !== navigation) return;
    await this.fly(book3d, () => this.document.querySelector<HTMLElement>(LANDING));
  }

  /**
   * The same way back. Resolves when the list may take the place of the book page. A book page
   * the reader came back to is scrolled down to its similar books: the big cover then flies in
   * from above the screen.
   */
  async back(slug: string): Promise<void> {
    const from = this.document.querySelector<HTMLElement>(LANDING);
    if (this.swiped || !from || !this.canFly()) return;
    await this.fly(from, () => {
      const books = this.left.get(slug)?.map((place) => place.deref()) ?? [];
      const book = books.filter((place) => place?.isConnected).at(-1);
      // a line of covers that was put aside starts from its first book again
      if (book?.closest('.strip')) {
        book.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      // on the shelf the cover is put away again, so the book lands as its spine
      const places = book ? [book, book.closest<HTMLElement>('a')] : [];
      return places.find((place) => place && this.flies(place)) ?? null;
    });
  }

  /** The clicked link's cover: in the link, or next to it in the same line or card. */
  private coverOf(slug: string): HTMLElement | null {
    const link = this.clicked;
    this.clicked = null;
    if (!link?.isConnected || !link.pathname.endsWith(`/books/${slug}`)) return null;
    const around = link.closest('li, article, .bb-turns');
    return (
      link.querySelector<HTMLElement>('bb-book-cover') ??
      around?.querySelector<HTMLElement>('bb-book-cover') ??
      null
    );
  }

  private canFly(): boolean {
    return typeof this.document.startViewTransition === 'function' && this.look.moves();
  }

  private flies(cover: HTMLElement): boolean {
    const view = this.document.defaultView;
    if (!view || !this.canFly()) return false;
    const { top, bottom, left, right } = cover.getBoundingClientRect();
    const seen = bottom > 0 && right > 0 && top < view.innerHeight && left < view.innerWidth;
    return seen && cover.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  /** Holds on to the image of the list, so that the new page draws it in its first picture. */
  private keep(src: string): Promise<unknown> {
    this.image = new Image();
    this.image.src = src;
    return this.image.decode().catch(() => undefined);
  }

  /** Resolves once the browser has its picture of the old page; `landing` is asked on the new. */
  private fly(from: HTMLElement, landing: () => HTMLElement | null): Promise<void> {
    return new Promise((leave) => {
      const flight = ++this.flight;
      // a reader in a hurry starts the next flight before this one lands, with the same cover
      const moves = (element: HTMLElement | null) => {
        if (this.flight === flight) this.moves(element);
      };
      moves(from);
      const transition = this.document.startViewTransition(async () => {
        moves(null);
        const opened = this.opened();
        leave();
        await opened;
        this.app.tick();
        moves(landing());
      });
      const over = () => moves(null);
      // a flight the browser gives up (another one started, the window is hidden) is no error
      transition.ready.catch(() => undefined);
      transition.updateCallbackDone.catch(() => undefined);
      transition.finished.then(over, over);
    });
  }

  /** Only one element at a time may have the name; the one before loses it. */
  private moves(element: HTMLElement | null): void {
    if (this.moving) this.moving.style.viewTransitionName = '';
    if (element) element.style.viewTransitionName = NAME;
    this.moving = element;
  }

  /** The new page is open and scrolled to its top (or the navigation came to nothing). */
  private opened(): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(limit);
        events.unsubscribe();
        // after the router's own answer to the same event
        setTimeout(resolve);
      };
      const limit = setTimeout(done, LONGEST_WAIT_MS);
      const events = this.router.events.subscribe((event) => {
        const last =
          event instanceof Scroll ||
          event instanceof NavigationCancel ||
          event instanceof NavigationError;
        if (last) done();
      });
    });
  }
}
