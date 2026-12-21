import { Injectable, computed, inject } from '@angular/core';
import {
  LucideArrowLeftRight,
  LucideBlend,
  LucideBookOpen,
  LucideChartColumn,
  LucideHouse,
  type LucideIconInput,
  LucideLibrary,
  LucideMessageCircle,
  LucideUser,
  LucideUserPlus,
  LucideUsers,
} from '@lucide/angular';

import { Auth } from '../auth/auth';
import { Badges } from '../social/badges';
import { TICKET_ICON } from './icons';
import { NavHistory } from './nav-history';

export interface NavItem {
  path: string;
  label: string;
  /** Where the label would be too long (the bottom bar on phones). */
  short?: string;
  icon: LucideIconInput;
  /** One line that says what is there. */
  text: string;
  /** Which count of things waiting for the reader the item shows. */
  badge?: 'friends' | 'trades' | 'messages';
  /** Guests see it too (the other items only lead to sign-in). */
  public?: boolean;
}

export interface NavGroup {
  id: 'explore' | 'mine' | 'social';
  label: string;
  items: NavItem[];
}

/** What the menus show (the bar, the menu sheet on phones, the search dialog), in one place. */
@Injectable({ providedIn: 'root' })
export class NavMenu {
  private readonly auth = inject(Auth);
  private readonly badges = inject(Badges);

  readonly home: NavItem = {
    path: '/',
    label: $localize`:@@nav.home:Početna`,
    icon: LucideHouse,
    text: '',
    public: true,
  };

  /** Every group and item, also those a guest does not see (the guide shows them all). */
  readonly allGroups: NavGroup[] = [
    {
      id: 'explore',
      label: $localize`:@@nav.group.explore:Istraži`,
      items: [
        {
          path: '/books',
          label: $localize`:@@nav.books:Knjige`,
          icon: LucideBookOpen,
          text: $localize`:@@nav.books.text:Sve što čitaoci drže na policama`,
          public: true,
        },
        {
          path: '/people',
          label: $localize`:@@nav.people:Čitaoci`,
          icon: LucideUsers,
          text: $localize`:@@nav.people.text:Ko čita šta, i u kom gradu`,
          public: true,
        },
        {
          path: '/stats',
          label: $localize`:@@nav.stats:Statistika`,
          icon: LucideChartColumn,
          text: $localize`:@@nav.stats.text:Najčitanije i najbolje ocenjene`,
          public: true,
        },
      ],
    },
    {
      id: 'mine',
      label: $localize`:@@nav.group.mine:Moje`,
      items: [
        {
          path: '/library',
          label: $localize`:@@nav.library:Moja biblioteka`,
          icon: LucideLibrary,
          text: $localize`:@@nav.library.text:Polica, lista želja i razmena`,
        },
        {
          path: '/profile',
          label: $localize`:@@nav.profile:Moj profil`,
          icon: LucideUser,
          text: $localize`:@@nav.profile.text:Kako te vide drugi čitaoci`,
        },
        {
          path: '/trades/mine',
          label: $localize`:@@nav.myTrades:Moje razmene`,
          icon: TICKET_ICON,
          text: $localize`:@@nav.myTrades.text:Primljeni i poslati zahtevi`,
          badge: 'trades',
        },
      ],
    },
    {
      id: 'social',
      label: $localize`:@@nav.group.social:Društvo`,
      items: [
        {
          path: '/friends',
          label: $localize`:@@nav.friends:Prijatelji`,
          icon: LucideUserPlus,
          text: $localize`:@@nav.friends.text:Zahtevi i tvoji ljudi`,
          badge: 'friends',
        },
        {
          path: '/similar',
          label: $localize`:@@nav.similar:Sličan ukus`,
          icon: LucideBlend,
          text: $localize`:@@nav.similar.text:Ljudi i knjige po tvom ukusu`,
        },
        {
          path: '/trades',
          label: $localize`:@@nav.allTrades:Sve razmene`,
          short: $localize`:@@nav.trades:Razmene`,
          icon: LucideArrowLeftRight,
          text: $localize`:@@nav.allTrades.text:Šta svi čitaoci nude i traže`,
          public: true,
        },
        {
          path: '/messages',
          label: $localize`:@@nav.messages:Poruke`,
          icon: LucideMessageCircle,
          text: $localize`:@@nav.messages.text:Razgovori sa čitaocima`,
          badge: 'messages',
        },
      ],
    },
  ];

  /** The groups and items this reader sees (a guest only the public ones). */
  readonly groups = computed(() => {
    const signedIn = this.auth.signedIn();
    return this.allGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => signedIn || item.public),
      }))
      .filter((group) => group.items.length);
  });

  /** The menu item of the current page (a book page keeps the one it was opened from). */
  readonly active = inject(NavHistory).section;

  /** The number on a menu item (0: no badge). */
  badgeOf(item: NavItem): number {
    if (item.badge === 'friends') return this.badges.friendRequests();
    if (item.badge === 'trades') return this.badges.tradeRequests();
    if (item.badge === 'messages') return this.badges.unreadMessages();
    return 0;
  }

  /** The sum of a group's counts: how many new things wait in it. */
  waiting(group: NavGroup): number {
    return group.items.reduce((sum, item) => sum + this.badgeOf(item), 0);
  }

  /** Everything that waits for the reader, for "Meni" in the bottom bar. */
  readonly allWaiting = computed(() =>
    this.groups().reduce((sum, group) => sum + this.waiting(group), 0),
  );

  /** Whether the current page belongs to this group. */
  contains(group: NavGroup): boolean {
    return group.items.some((item) => item.path === this.active());
  }

  /** One item by its path, if this reader sees it. */
  find(path: string): NavItem | undefined {
    return this.groups()
      .flatMap((group) => group.items)
      .find((item) => item.path === path);
  }
}
