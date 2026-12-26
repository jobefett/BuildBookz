import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Injector,
  computed,
  effect,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { Auth } from '../auth/auth';
import { type AppLang, injectLang, langPath, rememberLang } from '../i18n/locale';
import { Badges } from '../social/badges';
import { ToastHost, Toasts } from '../../shared/ui/toast';
import { Dock } from './dock';
import { KeptPages } from './kept-pages';
import { TopBar } from './top-bar';

/**
 * The frame of every page: the floating bar on top, the page, the footer and, on phones, the
 * bottom bar. Search (Ctrl K or "/"), the menu sheet and the quick guide open from here.
 */
@Component({
  selector: 'bb-shell',
  imports: [RouterLink, RouterOutlet, Dock, ToastHost, TopBar],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  host: { '(document:keydown)': 'onKey($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  private readonly auth = inject(Auth);
  private readonly badges = inject(Badges);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly injector = inject(Injector);
  private readonly lang = injectLang();
  protected readonly rememberLang = rememberLang;
  private readonly topBar = viewChild.required(TopBar);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** The same page in the other language (a full page load: each language is its own build). */
  protected readonly otherLang = computed(() => {
    const other: AppLang = this.lang === 'sr' ? 'en' : 'sr';
    return {
      href: langPath(other) + this.url(),
      label: other === 'en' ? 'English' : 'Srpski',
      code: other,
    };
  });

  constructor() {
    const kept = inject(KeptPages);
    inject(DestroyRef).onDestroy(() => kept.clear());
    // the counts are asked for again after every navigation (not the first: that is the
    // server-rendered one, reused from TransferState)
    let first = true;
    effect(() => {
      this.url();
      if (first) first = false;
      else untracked(() => this.badges.refresh());
    });
  }

  protected onKey(event: KeyboardEvent): void {
    const target = event.target as HTMLElement;
    const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
    const shortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    const slash = event.key === '/' && !typing && !event.ctrlKey && !event.metaKey;
    if (!shortcut && !slash) return;
    event.preventDefault();
    void this.openSearch();
  }

  protected async openSearch(): Promise<void> {
    const { openSearchPalette } = await import('../search/search-palette');
    openSearchPalette(this.injector);
  }

  protected async openGuide(): Promise<void> {
    const { openGuide } = await import('../guide/guide');
    openGuide(this.injector, 'menu');
  }

  protected async openMenu(): Promise<void> {
    const { openMenuSheet } = await import('./menu-sheet');
    const action = await openMenuSheet(this.injector);
    if (action === 'look') this.topBar().openLook();
    else if (action === 'sign-out') await this.signOut();
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    this.toasts.show($localize`:@@auth.signedOut:Odjavljen si.`);
    await this.router.navigateByUrl('/');
  }
}
