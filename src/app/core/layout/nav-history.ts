import { DOCUMENT, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { Location, isPlatformBrowser } from '@angular/common';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

import { Auth } from '../auth/auth';
import { SITE_NAME } from '../seo/seo';

/** The pages that have their own menu item (see the shell). */
export const SECTION_PATHS = [
  '/books',
  '/people',
  '/stats',
  '/library',
  '/profile',
  '/similar',
  '/friends',
  // before /trades, which would claim it as a page under it
  '/trades/mine',
  '/trades',
  '/messages',
] as const;

/** A page the reader left: where it was, what it was called and which menu item it had. */
export interface NavEntry {
  url: string;
  title: string;
  section: string | null;
}

/** How the reader got to a page: from where, and how many steps back in the browser that is. */
interface Arrival {
  from: NavEntry | null;
  steps: number;
}

const DIRECT: Arrival = { from: null, steps: 0 };

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] || '/';
}

/** A single book's page (not "Add a book", which belongs to the catalogue). */
export function isBookPage(url: string): boolean {
  const path = pathOf(url);
  return /^\/books\/[^/]+$/.test(path) && path !== '/books/add';
}

/**
 * The menu item of a page, or null when it has none (search, sign-in). A profile belongs to
 * "My profile" when it is the reader's own, otherwise to "Readers".
 */
export function sectionOf(url: string, myUsername: string | null | undefined): string | null {
  const path = pathOf(url);
  if (path === '/') return '/';
  if (path.startsWith('/u/')) {
    return myUsername && path === `/u/${myUsername}` ? '/profile' : '/people';
  }
  return SECTION_PATHS.find((item) => path === item || path.startsWith(`${item}/`)) ?? null;
}

/**
 * The menu item for the current page: a book page keeps the item of the page the reader
 * came from (library → book → book stays in "My library"); opened directly it is "Books".
 */
export function currentSection(
  url: string,
  from: NavEntry | null,
  myUsername: string | null | undefined,
): string | null {
  if (isBookPage(url)) return from ? from.section : '/books';
  return sectionOf(url, myUsername);
}

/** "Moja biblioteka · BuildBookz" → "Moja biblioteka"; "Ana (@ana) · BuildBookz" → "Ana". */
export function pageName(title: string): string {
  const name = title
    .replace(new RegExp(`\\s*·\\s*${SITE_NAME}$`), '')
    .replace(/\s*\(@[^)]*\)$/, '')
    .trim();
  return name && name !== SITE_NAME ? name : $localize`:@@nav.home:Početna`;
}

/**
 * Remembers the page the reader came from inside the app (browser only: on the server and
 * after a direct visit there is none). The book page's back link and the menu's active
 * item use it.
 */
@Injectable({ providedIn: 'root' })
export class NavHistory {
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  private readonly location = inject(Location);

  private readonly url = signal(this.router.url);
  private readonly arrival = signal<Arrival>(DIRECT);
  /** The same for every page of the visit, by the number of its navigation. */
  private readonly arrivals = new Map<number, Arrival>();

  /** The page the reader came from (another page, not the same one with other filters). */
  readonly from = computed(() => this.arrival().from);
  /** Its address, for a link. */
  readonly href = computed(() => {
    const from = this.from();
    return from && this.location.prepareExternalUrl(from.url);
  });

  /** The menu item of the current page. */
  readonly section = computed(() =>
    currentSection(this.url(), this.from(), this.auth.profile()?.username),
  );

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    let leaving: NavEntry | null = null;
    /** The page the browser goes back (or forward) to. */
    let again: number | undefined;
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        again = event.restoredState?.navigationId;
        leaving = {
          url: this.router.url,
          title: pageName(this.document.title),
          section: this.section(),
        };
      } else if (event instanceof NavigationEnd) {
        const url = event.urlAfterRedirects;
        const replaced = !!this.router.currentNavigation()?.extras.replaceUrl;
        const now = this.arrival();
        let next = now;
        if (again !== undefined) next = this.arrivals.get(again) ?? DIRECT;
        else if (leaving && pathOf(leaving.url) !== pathOf(url)) next = { from: leaving, steps: 1 };
        // a new tab or filter on the same page is not a new page, only one step more
        else if (now.from && !replaced) next = { ...now, steps: now.steps + 1 };
        this.arrivals.set(event.id, next);
        this.arrival.set(next);
        this.url.set(url);
      }
    });
  }

  /**
   * Follows a link to the page the reader came from by going back in the browser, so that page
   * is as it was left. Opening it in a new tab stays an ordinary link.
   */
  back(event: MouseEvent): void {
    const { steps } = this.arrival();
    if (!steps || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.location.historyGo(-steps);
  }
}
