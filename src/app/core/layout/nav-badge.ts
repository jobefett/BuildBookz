import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { type NavItem, NavMenu } from './nav-menu';

/** The number of requests or unread messages on a menu item, in words for screen readers. */
@Component({
  selector: 'bb-nav-badge',
  template: `
    @if (count(); as count) {
      <span class="bb-count" aria-hidden="true">{{ count }}</span>
      @if (item().badge === 'messages') {
        <span class="sr-only" i18n="@@nav.unread"
          >({count, plural,
            one {{{ count }} nepročitana poruka}
            few {{{ count }} nepročitane poruke}
            other {{{ count }} nepročitanih poruka}

          })</span
        >
      } @else {
        <span class="sr-only" i18n="@@nav.waiting"
          >({count, plural,
            one {{{ count }} novi zahtev}
            few {{{ count }} nova zahteva}
            other {{{ count }} novih zahteva}

          })</span
        >
      }
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NavBadge {
  private readonly menu = inject(NavMenu);
  readonly item = input.required<NavItem>();
  protected readonly count = computed(() => this.menu.badgeOf(this.item()));
}
