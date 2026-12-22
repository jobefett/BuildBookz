import {
  DestroyRef,
  ElementRef,
  Injectable,
  Injector,
  PLATFORM_ID,
  inject,
  untracked,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  type ActivatedRouteSnapshot,
  BaseRouteReuseStrategy,
  type DetachedRouteHandle,
  NavigationEnd,
  Router,
  destroyDetachedRouteHandle,
} from '@angular/router';

import { Auth } from '../auth/auth';
import { RoomLight } from '../theme/room-light';

/** This many left pages wait for the reader (a list and a few books); the oldest one goes first. */
const MOST = 8;

interface Kept {
  handle: DetachedRouteHandle;
  /** Who was signed in: a page is never shown again to somebody else. */
  reader: string | null;
}

/**
 * A list or a book the reader leaves (routes with `data.keep`) is put aside as it is, with its
 * rows, open tab, filter and covers, and taken out again when the browser goes back to it. So
 * Back shows the same page at once, where the reader left it, instead of loading a new one. A
 * link to the same page still opens a new one.
 *
 * The page asks for its data again quietly (`onReturn`), because the reader may have rated or
 * shelved a book meanwhile.
 */
@Injectable({ providedIn: 'root' })
export class KeptPages extends BaseRouteReuseStrategy {
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  // the router asks for its strategy while it is being created, so it is looked up later
  private readonly injector = inject(Injector);
  private readonly pages = new Map<string, Kept>();
  private returned = false;

  /** From one book (or reader) to another: the first page is put aside, not filled anew. */
  override shouldReuseRoute(future: ActivatedRouteSnapshot, curr: ActivatedRouteSnapshot): boolean {
    if (!super.shouldReuseRoute(future, curr)) return false;
    return !this.keeps(curr) || pathOf(future) === pathOf(curr);
  }

  override shouldDetach(route: ActivatedRouteSnapshot): boolean {
    // going back from a page that also waits further back: that one is the next to be shown
    return this.keeps(route) && !(this.goesBack() && this.pages.has(pathOf(route)));
  }

  override store(route: ActivatedRouteSnapshot, handle: DetachedRouteHandle | null): void {
    const path = pathOf(route);
    if (!handle) {
      // the router has just put the page back
      this.pages.delete(path);
      this.returned = true;
      return;
    }
    this.drop(path);
    this.pages.set(path, { handle, reader: this.reader() });
    if (this.pages.size > MOST) this.drop([...this.pages.keys()][0]);
    // the pointer never "leaves" a book on a page that is put aside
    this.injector.get(RoomLight).leave();
  }

  override shouldAttach(route: ActivatedRouteSnapshot): boolean {
    return this.waits(pathOf(route));
  }

  override retrieve(route: ActivatedRouteSnapshot): DetachedRouteHandle | null {
    return this.pages.get(pathOf(route))?.handle ?? null;
  }

  /** Whether the navigation that is running brings back a page that was kept. */
  waits(url: string): boolean {
    const kept = this.pages.get(url.split(/[?#]/)[0]);
    return !!kept && kept.reader === this.reader() && this.goesBack();
  }

  /** True once after a page was put back. */
  takeReturned(): boolean {
    const returned = this.returned;
    this.returned = false;
    return returned;
  }

  /** Lets every page go: the frame they were shown in is gone. */
  clear(): void {
    for (const path of [...this.pages.keys()]) this.drop(path);
  }

  private keeps(route: ActivatedRouteSnapshot): boolean {
    return this.browser && route.data['keep'] === true;
  }

  private goesBack(): boolean {
    return untracked(this.injector.get(Router).currentNavigation)?.trigger === 'popstate';
  }

  private drop(path: string): void {
    const kept = this.pages.get(path);
    this.pages.delete(path);
    if (kept) destroyDetachedRouteHandle(kept.handle);
  }

  private reader(): string | null {
    return untracked(this.injector.get(Auth).user)?.id ?? null;
  }
}

function pathOf(route: ActivatedRouteSnapshot): string {
  const segments = route.pathFromRoot.flatMap(({ url }) => url.map(({ path }) => path));
  return `/${segments.join('/')}`;
}

/** Runs what the parts of a kept page asked for with `onReturn`. */
@Injectable({ providedIn: 'root' })
class Returns {
  private readonly refreshes = new Map<() => void, Element>();

  constructor() {
    const kept = inject(KeptPages);
    inject(Router).events.subscribe((event) => {
      if (!(event instanceof NavigationEnd) || !kept.takeReturned()) return;
      // after the router has set the page's title
      queueMicrotask(() => {
        for (const [refresh, host] of [...this.refreshes]) if (host.isConnected) refresh();
      });
    });
  }

  add(refresh: () => void, host: Element): () => void {
    this.refreshes.set(refresh, host);
    return () => this.refreshes.delete(refresh);
  }
}

/**
 * Calls `refresh` when the reader comes back to the page this component is on and the page was
 * kept (see KeptPages). Must be called in a component's injection context; elsewhere, and on
 * the server, it does nothing.
 */
export function onReturn(refresh: () => void): void {
  const host = inject(ElementRef, { optional: true })?.nativeElement as Element | undefined;
  if (!host || !isPlatformBrowser(inject(PLATFORM_ID))) return;
  inject(DestroyRef).onDestroy(inject(Returns).add(refresh, host));
}
