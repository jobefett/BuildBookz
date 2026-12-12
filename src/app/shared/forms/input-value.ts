import {
  Directive,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  effect,
  inject,
  input,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/**
 * The value of a text field kept by the component (a search query, a filter), without losing
 * what the reader typed before the server-rendered page hydrated.
 *
 * A `[value]` property binding writes the field on hydration's first update and erases that
 * text. This directive writes the `value` attribute instead (the server renders it; a field
 * the reader already typed into keeps its text), hands text typed before hydration to the
 * component as an `input` event, and afterwards sets the field only when the component's
 * value really differs (e.g. after back/forward or a suggested query).
 *
 * `<input [bbValue]="text()" (input)="onInput($any($event.target).value)" />`
 */
@Directive({
  selector: 'input[bbValue]',
  host: { '[attr.value]': 'value()' },
})
export class InputValue {
  readonly value = input.required<string>({ alias: 'bbValue' });

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
    const field = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
    let hydrated = false;

    afterNextRender(() => {
      hydrated = true;
      if (field.value !== this.value()) {
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    effect(() => {
      const value = this.value();
      if (hydrated && field.value !== value) field.value = value;
    });
  }
}
