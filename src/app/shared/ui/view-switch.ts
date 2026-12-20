import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { LucideLayoutGrid, LucideLibrary, LucideList } from '@lucide/angular';

import { Look } from '../../core/theme/look';

/**
 * Korice / Lista / Polica: how books are shown. One choice for the whole site, also in the
 * settings behind the gear.
 */
@Component({
  selector: 'bb-view-switch',
  imports: [LucideLayoutGrid, LucideLibrary, LucideList],
  template: `
    <div class="bb-seg" role="group" i18n-aria-label="@@look.view" aria-label="Prikaz knjiga">
      <button
        type="button"
        class="bb-seg-item"
        [attr.aria-pressed]="look.view() === 'covers'"
        (click)="look.setView('covers')"
        i18n-title="@@view.covers"
        title="Korice"
      >
        <svg lucideLayoutGrid aria-hidden="true"></svg><span i18n="@@view.covers">Korice</span>
      </button>
      <button
        type="button"
        class="bb-seg-item"
        [attr.aria-pressed]="look.view() === 'list'"
        (click)="look.setView('list')"
        i18n-title="@@view.list"
        title="Lista"
      >
        <svg lucideList aria-hidden="true"></svg><span i18n="@@view.list">Lista</span>
      </button>
      <button
        type="button"
        class="bb-seg-item"
        [attr.aria-pressed]="look.view() === 'shelf'"
        (click)="look.setView('shelf')"
        i18n-title="@@view.shelf"
        title="Polica"
      >
        <svg lucideLibrary aria-hidden="true"></svg><span i18n="@@view.shelf">Polica</span>
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
      flex: none;
    }
    .bb-seg-item {
      min-height: 34px;
    }
    svg {
      width: 16px;
      height: 16px;
      flex: none;
    }
    /* icons only: the words stay for screen readers and as tooltips */
    @media (max-width: 1180px) {
      span {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ViewSwitch {
  protected readonly look = inject(Look);
}
