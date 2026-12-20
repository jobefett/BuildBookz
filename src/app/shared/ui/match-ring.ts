import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** How well two readers match, 0–100: a number inside a ring that is filled as far. */
@Component({
  selector: 'bb-match-ring',
  template: `
    <b>{{ value() }}%</b>
    <span class="sr-only" i18n="@@similar.match">poklapanja</span>
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      flex: none;
      place-items: center;
      width: var(--size, 72px);
      height: var(--size, 72px);
      border-radius: 50%;
      background: conic-gradient(var(--bb-accent) calc(var(--match) * 1%), var(--bb-line) 0);
    }
    :host::before {
      position: absolute;
      inset: 6px;
      border-radius: 50%;
      background: var(--bb-surface);
      content: '';
    }
    b {
      position: relative;
      font-size: calc(var(--size, 72px) * 0.25);
      font-weight: 650;
      font-variant-numeric: tabular-nums;
      line-height: 1;
    }
  `,
  host: { '[style.--match]': 'value()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MatchRing {
  readonly value = input.required<number>();
}
