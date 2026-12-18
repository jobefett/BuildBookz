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
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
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
import { NavHistory } from './nav-history';
import { Avatar } from '../../shared/ui/avatar';
import { Logo } from '../../shared/ui/logo';
import { ToastHost, Toasts } from '../../shared/ui/toast';

interface NavItem {
  path: string;
  label: string;
  /** Which count of things waiting for the reader the item shows. */
  badge?: 'friends' | 'trades' | 'messages';
  /** Guests see it too (the other items only lead to sign-in). */
  public?: boolean;
}

interface NavGroup {
  id: 'explore' | 'mine' | 'social';
  label: string;
  items: NavItem[];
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
    NgTemplateOutlet,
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

  protected readonly home: NavItem = {
    path: '/',
    label: $localize`:@@nav.home:Početna`,
    public: true,
  };
  private readonly allGroups: NavGroup[] = [
    {
      id: 'explore',
      label: $localize`:@@nav.group.explore:Istraži`,
      items: [
        { path: '/books', label: $localize`:@@nav.books:Knjige`, public: true },
        { path: '/people', label: $localize`:@@nav.people:Čitaoci`, public: true },
        { path: '/stats', label: $localize`:@@nav.stats:Statistika`, public: true },
      ],
    },
    {
      id: 'mine',
      label: $localize`:@@nav.group.mine:Moje`,
      items: [
        { path: '/library', label: $localize`:@@nav.library:Moja biblioteka` },
        { path: '/profile', label: $localize`:@@nav.profile:Moj profil` },
        { path: '/similar', label: $localize`:@@nav.similar:Sličan ukus` },
      ],
    },
    {
      id: 'social',
      label: $localize`:@@nav.group.social:Društvo`,
      items: [
        { path: '/friends', label: $localize`:@@nav.friends:Prijatelji`, badge: 'friends' },
        {
          path: '/trades',
          label: $localize`:@@nav.trades:Razmene`,
          badge: 'trades',
          public: true,
        },
        { path: '/messages', label: $localize`:@@nav.messages:Poruke`, badge: 'messages' },
      ],
    },
  ];

  /** The groups and items this reader sees (a guest only the public ones). */
  protected readonly groups = computed(() => {
    const signedIn = this.auth.signedIn();
    return this.allGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => signedIn || item.public),
      }))
      .filter((group) => group.items.length);
  });

  /** The sum of a group's counts, shown on it while it is closed. */
  protected groupBadge(group: NavGroup): number {
    return group.items.reduce((sum, item) => sum + this.badgeOf(item), 0);
  }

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

  /** The navigation item for the current page (a book page keeps the one it was opened from). */
  protected readonly activePath = inject(NavHistory).section;

  /**
   * Open groups: the active page's group opens on every navigation, the others keep what
   * the reader chose during this visit. Rendered on the server, so nothing jumps.
   */
  protected readonly openGroups = linkedSignal<string | undefined, ReadonlySet<string>>({
    source: () =>
      this.allGroups.find((group) => group.items.some((item) => item.path === this.activePath()))
        ?.id,
    computation: (active, previous) => {
      const open = new Set(previous?.value);
      if (active) open.add(active);
      return open;
    },
  });

  protected toggled(id: string, event: Event): void {
    const open = (event.target as HTMLDetailsElement).open;
    if (open === this.openGroups().has(id)) return;
    const next = new Set(this.openGroups());
    if (open) next.add(id);
    else next.delete(id);
    this.openGroups.set(next);
    if (this.browser) setTimeout(() => this.resetMarker());
  }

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

  /** The marker sits on the active item, or on its group while that group is closed. */
  protected resetMarker(): void {
    const active = this.navEl().nativeElement.querySelector<HTMLElement>('[aria-current="page"]');
    const closed = active?.closest('details:not([open])')?.querySelector('summary');
    if (closed instanceof HTMLElement) this.moveMarker(closed);
    else if (active) this.moveMarker(active);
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
