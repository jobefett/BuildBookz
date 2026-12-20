import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { conditionHint, conditionLabel } from '../../core/books/condition-labels';
import { CONDITIONS, type Condition } from '../../core/books/conditions';

/** "U kakvom je stanju?": the three conditions as cards that hold a radio button. */
@Component({
  selector: 'bb-condition-picker',
  template: `
    <fieldset [attr.aria-describedby]="missing() ? 'condition-error' : null">
      <legend i18n="@@condition.question">U kakvom je stanju?</legend>
      @for (option of options; track option) {
        <label>
          <input
            type="radio"
            name="condition"
            [id]="'condition-' + option"
            [value]="option"
            [checked]="value() === option"
            (change)="value.set(option)"
          />
          <span>
            <b>{{ label(option) }}</b>
            <small>{{ hint(option) }}</small>
          </span>
        </label>
      }
      @if (missing() && !value()) {
        <p id="condition-error" role="alert" i18n="@@condition.missing">
          Izaberi stanje, da druga strana zna šta dobija.
        </p>
      }
    </fieldset>
  `,
  styles: `
    fieldset {
      display: grid;
      gap: 8px;
      min-width: 0;
    }
    legend {
      margin-bottom: 8px;
      font-weight: 600;
    }
    label {
      display: grid;
      grid-template-columns: 20px minmax(0, 1fr);
      align-items: start;
      gap: 12px;
      padding: 12px 14px;
      border: 1px solid var(--bb-line);
      border-radius: var(--bb-radius);
      cursor: pointer;
    }
    label:hover {
      border-color: var(--bb-line-2);
    }
    label:has(:checked) {
      border-color: var(--bb-accent-text);
      box-shadow: inset 0 0 0 1px var(--bb-accent-text);
    }
    input {
      width: 18px;
      height: 18px;
      margin: 2px 0 0;
      accent-color: var(--bb-accent-text);
    }
    b,
    small {
      display: block;
    }
    b {
      font-weight: 600;
    }
    small {
      color: var(--bb-muted);
      font-size: 13.5px;
      line-height: 1.45;
      text-wrap: pretty;
    }
    p {
      color: var(--bb-danger);
      font-size: 14px;
      font-weight: 500;
    }
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConditionPicker {
  readonly value = model<Condition | null>(null);
  /** The reader tried to go on without a choice. */
  readonly missing = input(false);

  protected readonly options = CONDITIONS;
  protected readonly label = conditionLabel;
  protected readonly hint = conditionHint;
}
