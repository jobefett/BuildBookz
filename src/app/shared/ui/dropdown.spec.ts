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

@Component({
  imports: [DROPDOWN],
  template: `
    <nav bbDropdownGroup>
      @for (name of ['a', 'b']; track name) {
        <div bbDropdown>
          <button [id]="name" type="button" bbDropdownTrigger>{{ name }}</button>
          <div bbDropdownPanel><a href="#x">x</a></div>
        </div>
      }
    </nav>
  `,
})
class Menu {}

describe('Dropdowns in a group', () => {
  const button = (id: string) => document.getElementById(id)!;
  const open = (id: string) => button(id).getAttribute('aria-expanded') === 'true';

  async function menu() {
    const fixture = TestBed.createComponent(Menu);
    document.body.append(fixture.nativeElement);
    await fixture.whenStable();
    const point = async (id: string, type: string, pointerType = 'mouse', wait = 130) => {
      const event = new Event(type);
      Object.assign(event, { pointerType });
      button(id).dispatchEvent(event);
      await new Promise((resolve) => setTimeout(resolve, wait));
      await fixture.whenStable();
    };
    const click = async (id: string) => {
      button(id).click();
      await fixture.whenStable();
    };
    return { point, click, done: () => fixture.nativeElement.remove() };
  }

  it('opens the next one under the mouse once one is open', async () => {
    const { point, click, done } = await menu();
    await point('b', 'pointerenter');
    expect(open('b')).toBe(false); // nothing is open yet: a click opens the first one

    button('a').focus();
    await click('a');
    await point('b', 'pointerenter');
    expect([open('a'), open('b')]).toEqual([false, true]);
    expect(document.activeElement).toBe(button('b'));
    // the click that often follows does not close it again
    await click('b');
    expect(open('b')).toBe(true);
    done();
  });

  it('ignores a button the mouse only crosses, and a finger', async () => {
    const { point, click, done } = await menu();
    await click('a');
    await point('b', 'pointerenter', 'mouse', 10);
    await point('b', 'pointerleave');
    await point('b', 'pointerenter', 'touch');
    expect([open('a'), open('b')]).toEqual([true, false]);
    done();
  });
});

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
