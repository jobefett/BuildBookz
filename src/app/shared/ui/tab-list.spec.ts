import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { TabList } from './tab-list';

@Component({
  imports: [TabList],
  template: `
    <div role="tablist" bbTabList>
      @for (id of ids; track id) {
        <button
          type="button"
          role="tab"
          [id]="id"
          [attr.aria-selected]="active() === id"
          [attr.tabindex]="active() === id ? 0 : -1"
          (click)="active.set(id)"
        >
          {{ id }}
        </button>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Host {
  readonly ids = ['a', 'b', 'c'];
  readonly active = signal('a');
}

describe('TabList', () => {
  async function setup() {
    const fixture = TestBed.createComponent(Host);
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    const tab = (id: string) => fixture.nativeElement.querySelector(`#${id}`) as HTMLButtonElement;
    const press = async (id: string, key: string) => {
      tab(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
    };
    return { fixture, tab, press };
  }

  it('moves and selects with the arrow keys, wrapping around', async () => {
    const { fixture, tab, press } = await setup();
    await press('a', 'ArrowRight');
    expect(fixture.componentInstance.active()).toBe('b');
    expect(document.activeElement).toBe(tab('b'));
    await press('b', 'ArrowLeft');
    await press('a', 'ArrowLeft');
    expect(fixture.componentInstance.active()).toBe('c');
    expect(tab('c').getAttribute('tabindex')).toBe('0');
    expect(tab('a').getAttribute('tabindex')).toBe('-1');
  });

  it('jumps to the ends with Home and End and ignores other keys', async () => {
    const { fixture, press } = await setup();
    await press('a', 'End');
    expect(fixture.componentInstance.active()).toBe('c');
    await press('c', 'Home');
    expect(fixture.componentInstance.active()).toBe('a');
    await press('a', 'ArrowDown');
    expect(fixture.componentInstance.active()).toBe('a');
  });
});
