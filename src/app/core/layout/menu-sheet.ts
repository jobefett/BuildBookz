import { ChangeDetectionStrategy, Component, type Injector, inject } from '@angular/core';
import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { Overlay } from '@angular/cdk/overlay';
import { RouterLink } from '@angular/router';
import { LucideDynamicIcon, LucideSettings } from '@lucide/angular';

import { Auth } from '../auth/auth';
import { NavBadge } from './nav-badge';
import { NavMenu } from './nav-menu';

/** What the reader asked for besides a page; the shell does it once the sheet is closed. */
export type SheetAction = 'look' | 'sign-out';

/** "Meni" on phones: every page of the site in a sheet that comes up from the bottom. */
@Component({
  selector: 'bb-menu-sheet',
  imports: [RouterLink, LucideDynamicIcon, LucideSettings, NavBadge],
  template: `
    <div class="grab" aria-hidden="true"></div>
    <nav i18n-aria-label="@@nav.main" aria-label="Glavna navigacija">
      <a
        [routerLink]="menu.home.path"
        [attr.aria-current]="menu.active() === menu.home.path ? 'page' : null"
        (click)="ref.close()"
      >
        <svg [lucideIcon]="menu.home.icon" class="size-5" aria-hidden="true"></svg>
        <span class="label">{{ menu.home.label }}</span>
      </a>
      @for (group of menu.groups(); track group.id) {
        <p>{{ group.label }}</p>
        @for (item of group.items; track item.path) {
          <a
            [routerLink]="item.path"
            [attr.aria-current]="menu.active() === item.path ? 'page' : null"
            (click)="ref.close()"
          >
            <svg [lucideIcon]="item.icon" class="size-5" aria-hidden="true"></svg>
            <span class="label">{{ item.label }}</span>
            <bb-nav-badge [item]="item" />
          </a>
        }
      }
    </nav>
    <div class="foot">
      <button type="button" class="bb-btn bb-btn-sm" (click)="ref.close('look')">
        <svg lucideSettings class="size-4" aria-hidden="true"></svg>
        <ng-container i18n="@@look.short">Izgled</ng-container>
      </button>
      @if (auth.signedIn()) {
        <a class="bb-btn bb-btn-sm" routerLink="/account" (click)="ref.close()" i18n="@@nav.account"
          >Nalog</a
        >
        <button type="button" class="bb-btn bb-btn-sm" (click)="ref.close('sign-out')">
          <span i18n="@@menu.signOut">Odjavi se</span>
        </button>
      } @else {
        <a class="bb-btn bb-btn-sm" routerLink="/login" (click)="ref.close()" i18n="@@menu.signIn"
          >Prijavi se</a
        >
        <a
          class="bb-btn bb-btn-primary bb-btn-sm"
          routerLink="/register"
          (click)="ref.close()"
          i18n="@@nav.signUp"
          >Napravi nalog</a
        >
      }
    </div>
  `,
  styleUrl: './menu-sheet.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuSheet {
  protected readonly menu = inject(NavMenu);
  protected readonly auth = inject(Auth);
  protected readonly ref = inject<DialogRef<SheetAction>>(DialogRef);
}

/** Loaded on the first tap (`import('./menu-sheet')`), so the dialog code is not in every page. */
export function openMenuSheet(injector: Injector): Promise<SheetAction | undefined> {
  const ref = injector.get(Dialog).open<SheetAction>(MenuSheet, {
    positionStrategy: injector.get(Overlay).position().global().bottom('0').left('0'),
    width: '100%',
    backdropClass: 'bb-backdrop',
    ariaLabel: $localize`:@@menu.open:Meni`,
  });
  // after the click that closed the sheet: the look settings would take it for a click outside
  return new Promise((resolve) => ref.closed.subscribe((action) => setTimeout(resolve, 0, action)));
}
