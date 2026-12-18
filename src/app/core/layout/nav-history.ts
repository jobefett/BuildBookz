import { DOCUMENT, Injectable, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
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
  '/trades',
  '/messages',
] as const;

/** A page the reader left: where it was, what it was called and which menu item it had. */
export interface NavEntry {
  url: string;
  title: string;
  section: string | null;
}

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

  private readonly url = signal(this.router.url);
  private readonly previous = signal<NavEntry | null>(null);

  /** The page the reader came from (another page, not the same one with other filters). */
  readonly from = this.previous.asReadonly();

  /** The menu item of the current page. */
  readonly section = computed(() =>
    currentSection(this.url(), this.previous(), this.auth.profile()?.username),
  );

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    let leaving: NavEntry | null = null;
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        leaving = {
          url: this.router.url,
          title: pageName(this.document.title),
          section: this.section(),
        };
      } else if (event instanceof NavigationEnd) {
        const url = event.urlAfterRedirects;
        // a new tab or filter on the same page is not a new page
        if (leaving && pathOf(leaving.url) !== pathOf(url)) this.previous.set(leaving);
        this.url.set(url);
      }
    });
  }
}
