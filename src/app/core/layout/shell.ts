import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { CdkMenu, CdkMenuItem, CdkMenuItemCheckbox, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { LucideChevronDown, LucideMenu, LucideSearch } from '@lucide/angular';
import { filter, map } from 'rxjs';

import { Auth } from '../auth/auth';
import { injectLang } from '../i18n/locale';
import { Badges } from '../social/badges';
import { ThemeService } from '../theme/theme';
import { Avatar } from '../../shared/ui/avatar';
import { Logo } from '../../shared/ui/logo';
import { ToastHost, Toasts } from '../../shared/ui/toast';

interface NavItem {
  path: string;
  label: string;
  /** Which count of things waiting for the reader the item shows. */
  badge?: 'friends' | 'trades' | 'messages';
}

const ABOVE: ConnectedPosition[] = [
  { originX: 'start', originY: 'top', overlayX: 'start', overlayY: 'bottom', offsetY: -6 },
];
const BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/**
 * The app frame of design F: a sheet with the sidebar (navigation with a sliding marker,
 * the reader chip) and the main paper surface with the top tools. On narrow screens the
 * sidebar becomes a drawer.
 */
@Component({
  selector: 'bb-shell',
  imports: [
    RouterOutlet,
    RouterLink,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemCheckbox,
    CdkMenuTrigger,
    LucideMenu,
    LucideSearch,
    LucideChevronDown,
    Avatar,
    Logo,
    ToastHost,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
  host: { '(document:keydown.escape)': 'closeDrawer()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Shell {
  protected readonly auth = inject(Auth);
  private readonly badges = inject(Badges);
  protected readonly theme = inject(ThemeService);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  protected readonly lang = injectLang();

  protected readonly above = ABOVE;
  protected readonly belowEnd = BELOW_END;

  protected readonly nav: NavItem[] = [
    { path: '/', label: $localize`:@@nav.home:Početna` },
    { path: '/books', label: $localize`:@@nav.books:Knjige` },
    { path: '/people', label: $localize`:@@nav.people:Čitaoci` },
    { path: '/similar', label: $localize`:@@nav.similar:Sličan ukus` },
    { path: '/stats', label: $localize`:@@nav.stats:Statistika` },
    { path: '/friends', label: $localize`:@@nav.friends:Prijatelji`, badge: 'friends' },
    { path: '/trades', label: $localize`:@@nav.trades:Razmene`, badge: 'trades' },
    { path: '/messages', label: $localize`:@@nav.messages:Poruke`, badge: 'messages' },
    { path: '/library', label: $localize`:@@nav.library:Moja biblioteka` },
    { path: '/profile', label: $localize`:@@nav.profile:Moj profil` },
  ];

  /** The number on a menu item (0: no badge). */
  protected badgeOf(item: NavItem): number {
    if (item.badge === 'friends') return this.badges.friendRequests();
    if (item.badge === 'trades') return this.badges.tradeRequests();
    if (item.badge === 'messages') return this.badges.unreadMessages();
    return 0;
  }

  protected readonly drawerOpen = signal(false);
  protected readonly markerTop = signal<number | null>(null);
  private readonly navEl = viewChild.required<ElementRef<HTMLElement>>('navEl');

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** The navigation item for the current page (a profile belongs to "My profile" or "Readers"). */
  protected readonly activePath = computed(() => {
    const url = this.url().split(/[?#]/)[0];
    if (url.startsWith('/u/')) {
      const mine = this.auth.profile()?.username;
      return mine && url === `/u/${mine}` ? '/profile' : '/people';
    }
    if (url === '/') return '/';
    return (
      this.nav.find(
        (item) => item.path !== '/' && (url === item.path || url.startsWith(`${item.path}/`)),
      )?.path ?? null
    );
  });

  /** The same page in the other language (a full page load: each language is its own build). */
  protected readonly otherLang = computed(() => {
    const other = this.lang === 'sr' ? 'en' : 'sr';
    return {
      href: `/${other}${this.url()}`,
      label: other === 'en' ? 'English' : 'Srpski',
      code: other,
    };
  });

  /** The name on the account button; never empty, so the button is always visible. */
  protected readonly firstName = computed(() => {
    const profile = this.auth.profile();
    return (
      profile?.display_name.split(' ')[0] ||
      profile?.username ||
      $localize`:@@menu.account:Moj nalog`
    );
  });

  constructor() {
    afterNextRender(() => this.resetMarker());
    // the marker follows the active item (also when the profile loads after the first render)
    effect(() => {
      this.activePath();
      if (this.browser) setTimeout(() => this.resetMarker());
    });
    this.router.events
      .pipe(filter((event) => event instanceof NavigationEnd))
      .subscribe(() => this.drawerOpen.set(false));
    // the counts are asked for again after every navigation (not the first: that is the
    // server-rendered one, reused from TransferState)
    let first = true;
    effect(() => {
      this.url();
      if (first) first = false;
      else untracked(() => this.badges.refresh());
    });
  }

  protected moveMarker(link: EventTarget | null): void {
    if (link instanceof HTMLElement)
      this.markerTop.set(link.offsetTop + (link.offsetHeight - 20) / 2);
  }

  protected resetMarker(): void {
    const active = this.navEl().nativeElement.querySelector<HTMLElement>('[aria-current="page"]');
    if (active) this.moveMarker(active);
    else this.markerTop.set(null);
  }

  protected openDrawer(): void {
    this.drawerOpen.set(true);
    setTimeout(() => this.navEl().nativeElement.querySelector<HTMLElement>('a')?.focus());
  }

  protected closeDrawer(): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    this.document.querySelector<HTMLElement>('#menu-button')?.focus();
  }

  protected async signOut(): Promise<void> {
    await this.auth.signOut();
    this.toasts.show($localize`:@@auth.signedOut:Odjavljen si.`);
    await this.router.navigateByUrl('/');
  }
}
