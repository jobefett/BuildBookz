import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';

import { conditionHint, conditionLabel } from '../../core/books/condition-labels';
import { CONDITIONS, type Condition } from '../../core/books/conditions';
import { type Choice, ChoiceCards } from './choice-cards';

/** "U kakvom je stanju?": the three conditions as cards that hold a radio button. */
@Component({
  selector: 'bb-condition-picker',
  imports: [ChoiceCards],
  template: `
    <bb-choice-cards
      name="condition"
      [legend]="legend() || question"
      [options]="options"
      [(value)]="value"
      [error]="missing() && !value() ? missingText : null"
    />
  `,
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConditionPicker {
  readonly value = model<Condition | null>(null);
  /** The reader tried to go on without a choice. */
  readonly missing = input(false);
  /** The question, when it is about a particular copy. */
  readonly legend = input('');

  protected readonly question = $localize`:@@condition.question:U kakvom je stanju?`;
  protected readonly missingText = $localize`:@@condition.missing:Izaberi stanje, da druga strana zna šta dobija.`;
  protected readonly options: Choice<Condition>[] = CONDITIONS.map((value) => ({
    value,
    label: conditionLabel(value),
    hint: conditionHint(value),
  }));
}
