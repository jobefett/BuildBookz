import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { LucidePencil } from '@lucide/angular';

import { conditionLabel } from '../../core/books/condition-labels';
import type { Condition } from '../../core/books/conditions';
import type { MyEntry } from '../../core/books/shelf';
import type { CoverBook } from './book-cover';
import { openConditionDialog } from './condition-dialog';

/**
 * The condition of a copy that is offered: "Kao nova", "Čitana", "Oštećena", or that its owner
 * has not said (offers from before conditions existed). On the reader's own copy (`mine`) it is
 * a button that opens the dialog to change it.
 */
@Component({
  selector: 'bb-condition',
  imports: [LucidePencil],
  template: `
    @if (mine()) {
      <button
        type="button"
        class="tag"
        [attr.data-condition]="value() ?? 'none'"
        [attr.aria-label]="changeLabel()"
        (click)="change()"
      >
        {{ name() ?? fillIn }}
        <svg lucidePencil class="size-3.25" aria-hidden="true"></svg>
      </button>
    } @else {
      <span class="tag" [attr.data-condition]="value() ?? 'none'">
        @if (name(); as name) {
          <span class="sr-only" i18n="@@condition.prefix">Stanje:</span>&ngsp;{{ name }}
        } @else {
          <ng-container i18n="@@condition.none">Stanje nije navedeno</ng-container>
        }
      </span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      min-height: 26px;
      padding: 0 8px;
      border: 1px solid var(--tone, var(--bb-line-2));
      border-radius: var(--bb-radius-xs);
      color: var(--ink, var(--bb-ink-2));
      font-size: 13px;
      font-weight: 500;
      line-height: 1.2;
      white-space: nowrap;
    }
    [data-condition='like_new'] {
      --ink: var(--bb-ok);
      --tone: color-mix(in oklab, var(--bb-ok) 55%, transparent);
    }
    [data-condition='damaged'] {
      --ink: var(--bb-wait);
      --tone: color-mix(in oklab, var(--bb-wait) 55%, transparent);
    }
    span[data-condition='none'] {
      padding: 0;
      border: 0;
      color: var(--bb-muted);
      font-weight: 400;
    }
    button {
      position: relative;
      gap: 6px;
    }
    button:hover {
      background: var(--bb-hover);
    }
    button[data-condition='none'] {
      border-style: dashed;
    }
    /* easier to hit with a finger than it looks */
    button::after {
      position: absolute;
      inset: -7px -2px;
      content: '';
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConditionTag {
  private readonly dialog = inject(Dialog);

  readonly value = input.required<Condition | null>();
  /** The reader's own offered copy, to say or change its condition; null: somebody else's. */
  readonly mine = input<CoverBook | null>(null);
  /** The reader changed the condition or took the offer back. */
  readonly changed = output<MyEntry>();

  protected readonly fillIn = $localize`:@@condition.fillIn:Navedi stanje`;
  protected readonly name = computed(() => {
    const value = this.value();
    return value && conditionLabel(value);
  });
  protected readonly changeLabel = computed(() => {
    const title = this.mine()?.title ?? '';
    const name = this.name();
    return name
      ? $localize`:@@condition.change:${name}:condition:, promeni stanje: ${title}:title:`
      : $localize`:@@condition.fillInFor:Navedi stanje: ${title}:title:`;
  });

  protected change(): void {
    const book = this.mine();
    if (!book) return;
    openConditionDialog(this.dialog, { book, condition: this.value(), offered: true }).subscribe(
      (entry) => {
        if (entry) this.changed.emit(entry);
      },
    );
  }
}
