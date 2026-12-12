import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { InputValue } from './input-value';

@Component({
  imports: [InputValue],
  template: `<input [bbValue]="text()" (input)="typed.push($any($event.target).value)" />`,
})
class Host {
  readonly text = signal('dune');
  readonly typed: string[] = [];
}

async function render() {
  const fixture = TestBed.createComponent(Host);
  await fixture.whenStable();
  const field = (fixture.nativeElement as HTMLElement).querySelector('input')!;
  return { fixture, field, host: fixture.componentInstance };
}

describe('InputValue', () => {
  it('renders the value as the attribute and the shown text', async () => {
    const { field } = await render();
    expect(field.getAttribute('value')).toBe('dune');
    expect(field.value).toBe('dune');
  });

  it('sets the field when the component value changes later', async () => {
    const { fixture, field, host } = await render();
    host.text.set('hobit');
    await fixture.whenStable();
    expect(field.value).toBe('hobit');
  });

  it('leaves text the reader typed alone when the component already has it', async () => {
    const { fixture, field, host } = await render();
    field.value = 'dun';
    host.text.set('dun');
    await fixture.whenStable();
    expect(field.value).toBe('dun');
    expect(host.typed).toEqual([]);
  });
});
