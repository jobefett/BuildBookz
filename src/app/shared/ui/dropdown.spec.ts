import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DROPDOWN } from './dropdown';

@Component({
  imports: [DROPDOWN],
  template: `
    <div bbDropdown>
      <button id="trigger" type="button" bbDropdownTrigger>Open</button>
      <div bbDropdownPanel>
        <a id="one" href="#one">One</a>
        <button id="two" type="button">Two</button>
      </div>
    </div>
    <button id="outside" type="button">Outside</button>
  `,
})
class Host {}

async function render() {
  const fixture = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  await fixture.whenStable();
  const el = (id: string) => document.getElementById(id)!;
  const key = async (target: HTMLElement, name: string) => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }),
    );
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const click = async (id: string) => {
    el(id).click();
    await fixture.whenStable();
  };
  const open = () => el('trigger').getAttribute('aria-expanded') === 'true';
  return { el, key, click, open, done: () => fixture.nativeElement.remove() };
}

describe('Dropdown', () => {
  it('opens and closes with its button, which points at the panel', async () => {
    const { el, click, open, done } = await render();
    expect(open()).toBe(false);
    await click('trigger');
    expect(open()).toBe(true);
    const panel = document.getElementById(el('trigger').getAttribute('aria-controls')!);
    expect(panel?.contains(el('one'))).toBe(true);
    await click('trigger');
    expect(open()).toBe(false);
    done();
  });

  it('closes on a click outside and after a link, not after a button inside', async () => {
    const { click, open, done } = await render();
    await click('trigger');
    await click('two');
    expect(open()).toBe(true);
    await click('outside');
    expect(open()).toBe(false);
    await click('trigger');
    await click('one');
    expect(open()).toBe(false);
    done();
  });

  it('moves with the arrows and gives focus back on Escape', async () => {
    const { el, key, open, done } = await render();
    el('trigger').focus();
    await key(el('trigger'), 'ArrowDown');
    expect(open()).toBe(true);
    expect(document.activeElement).toBe(el('one'));
    await key(el('one'), 'ArrowDown');
    expect(document.activeElement).toBe(el('two'));
    await key(el('two'), 'ArrowDown');
    expect(document.activeElement).toBe(el('one'));
    await key(el('one'), 'Escape');
    expect(open()).toBe(false);
    expect(document.activeElement).toBe(el('trigger'));
    done();
  });

  it('closes when focus moves elsewhere', async () => {
    const { el, click, open, done } = await render();
    el('trigger').focus();
    await click('trigger');
    el('outside').focus();
    expect(open()).toBe(true); // rendered after the next change detection
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(open()).toBe(false);
    done();
  });
});
