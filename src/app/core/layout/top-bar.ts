import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideChevronDown,
  LucideDynamicIcon,
  LucideLibrary,
  LucideLogOut,
  LucideSearch,
  LucideSettings,
  LucideUser,
} from '@lucide/angular';

import { Auth } from '../auth/auth';
import { Avatar } from '../../shared/ui/avatar';
import { DROPDOWN, Dropdown } from '../../shared/ui/dropdown';
import { Logo } from '../../shared/ui/logo';
import { KEY_ICON, TICKET_ICON } from './icons';
import { LookPanel } from './look-panel';
import { NavBadge } from './nav-badge';
import { NavMenu } from './nav-menu';

/**
 * The floating bar: the ribbon with the logo, the menu groups as dropdowns, search, the look
 * settings and the account (or sign-in). On phones the menu moves to the bottom bar.
 */
@Component({
  selector: 'bb-top-bar',
  imports: [
    RouterLink,
    DROPDOWN,
    LucideChevronDown,
    LucideDynamicIcon,
    LucideLibrary,
    LucideLogOut,
    LucideSearch,
    LucideSettings,
    LucideUser,
    Avatar,
    Logo,
    LookPanel,
    NavBadge,
  ],
  templateUrl: './top-bar.html',
  styleUrl: './top-bar.css',
  host: { '[class.scrolled]': 'scrolled()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TopBar {
  protected readonly auth = inject(Auth);
  protected readonly menu = inject(NavMenu);
  protected readonly ticket = TICKET_ICON;
  protected readonly key = KEY_ICON;
  private readonly look = viewChild.required<Dropdown>('look');

  readonly searchOpened = output();
  readonly signedOut = output();

  /** The glass gets more solid and the ribbon shorter once the page scrolls under the bar. */
  protected readonly scrolled = signal(false);
  protected readonly shortcut = signal('Ctrl K');

  /** Never empty, also for a reader whose profile row is missing. */
  protected readonly accountLabel = computed(() => {
    const profile = this.auth.profile();
    const name = profile?.display_name || profile?.username;
    const account = $localize`:@@menu.account:Moj nalog`;
    return name ? `${account}, ${name}` : account;
  });

  constructor() {
    const window = inject(DOCUMENT).defaultView;
    const destroyed = inject(DestroyRef);
    afterNextRender(() => {
      if (!window) return;
      if (/Mac|iPhone|iPad/.test(window.navigator.platform)) this.shortcut.set('⌘K');
      const onScroll = () => this.scrolled.set(window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      destroyed.onDestroy(() => window.removeEventListener('scroll', onScroll));
    });
  }

  /** Opens the look settings (from the menu sheet on phones). */
  openLook(): void {
    this.look().open(true);
  }
}
