import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon, LucideMenu, LucideSearch } from '@lucide/angular';

import { Auth } from '../auth/auth';
import { NavMenu } from './nav-menu';

/** The bottom bar on phones: the pages a thumb needs most, search and the whole menu. */
@Component({
  selector: 'bb-dock',
  imports: [RouterLink, LucideDynamicIcon, LucideMenu, LucideSearch],
  template: `
    <nav i18n-aria-label="@@nav.quick" aria-label="Brza navigacija">
      <a routerLink="/" [attr.aria-current]="current('/')">
        <svg [lucideIcon]="menu.home.icon" aria-hidden="true"></svg>
        <span>{{ menu.home.label }}</span>
      </a>
      @if (books(); as item) {
        <a [routerLink]="item.path" [attr.aria-current]="current(item.path)">
          <svg [lucideIcon]="item.icon" aria-hidden="true"></svg>
          <span>{{ item.label }}</span>
        </a>
      }
      <button type="button" aria-haspopup="dialog" (click)="searchOpened.emit()">
        <svg lucideSearch aria-hidden="true"></svg>
        <span i18n="@@nav.search.short">Traži</span>
      </button>
      @if (fourth(); as item) {
        <a [routerLink]="item.path" [attr.aria-current]="current(item.path)">
          <svg [lucideIcon]="item.icon" aria-hidden="true"></svg>
          @if (item.path === '/library') {
            <span i18n="@@nav.library.short">Biblioteka</span>
          } @else {
            <span>{{ item.short ?? item.label }}</span>
          }
        </a>
      }
      <button type="button" aria-haspopup="dialog" (click)="menuOpened.emit()">
        <svg lucideMenu aria-hidden="true"></svg>
        <span i18n="@@menu.open">Meni</span>
        @if (menu.allWaiting(); as count) {
          <span class="dot" aria-hidden="true"></span>
          <span class="sr-only" i18n="@@nav.groupWaiting"
            >({count, plural,
              one {{{ count }} novo}
              few {{{ count }} nova}
              other {{{ count }} novih}

            })</span
          >
        }
      </button>
    </nav>
  `,
  styleUrl: './dock.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dock {
  protected readonly menu = inject(NavMenu);
  private readonly auth = inject(Auth);

  readonly searchOpened = output();
  readonly menuOpened = output();

  protected readonly books = computed(() => this.menu.find('/books'));
  /** The reader's own library; a guest has none, so the trades. */
  protected readonly fourth = computed(() =>
    this.menu.find(this.auth.signedIn() ? '/library' : '/trades'),
  );

  protected current(path: string): 'page' | null {
    return this.menu.active() === path ? 'page' : null;
  }
}
