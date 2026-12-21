import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

/** One choice: what it is called and, below, what it means. */
export interface Choice<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

/**
 * A question with a few answers as cards that hold a radio button ("U kakvom je stanju?",
 * "Šta nudiš zauzvrat?"). The radios are named and identified by `name`: `<name>-<value>`.
 */
@Component({
  selector: 'bb-choice-cards',
  template: `
    <fieldset [attr.aria-describedby]="error() ? name() + '-error' : null">
      @if (legend()) {
        <legend>{{ legend() }}</legend>
      }
      @for (option of options(); track option.value) {
        <label>
          <input
            type="radio"
            [name]="name()"
            [id]="name() + '-' + option.value"
            [value]="option.value"
            [checked]="value() === option.value"
            (change)="value.set(option.value)"
          />
          <span>
            <b>{{ option.label }}</b>
            @if (option.hint) {
              <small>{{ option.hint }}</small>
            }
          </span>
        </label>
      }
      @if (error(); as message) {
        <p [id]="name() + '-error'" role="alert">{{ message }}</p>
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
export class ChoiceCards<T extends string = string> {
  /** The radios' name, and the start of their ids. */
  readonly name = input.required<string>();
  readonly legend = input('');
  readonly options = input.required<readonly Choice<T>[]>();
  readonly value = model<T | null>(null);
  /** Shown under the cards and announced, when the reader went on without a valid choice. */
  readonly error = input<string | null>(null);
}
