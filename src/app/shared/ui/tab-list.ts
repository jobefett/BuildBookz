import { Directive } from '@angular/core';

const KEYS = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

/**
 * Keyboard support for a `role="tablist"` of `role="tab"` buttons (WAI-ARIA tabs with automatic
 * activation): Left/Right move to the previous/next tab and wrap, Home/End to the first/last,
 * and the tab that gets focus is chosen at once. Only the selected tab is in the Tab order;
 * the template gives the others `tabindex="-1"`.
 */
@Directive({
  selector: '[bbTabList]',
  host: { '(keydown)': 'onKey($event)' },
})
export class TabList {
  protected onKey(event: KeyboardEvent): void {
    if (!KEYS.has(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    const list = event.currentTarget as HTMLElement;
    const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
    const current = tabs.indexOf(event.target as HTMLElement);
    if (current < 0 || !tabs.length) return;

    const last = tabs.length - 1;
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? last
          : event.key === 'ArrowRight'
            ? (current + 1) % tabs.length
            : (current - 1 + tabs.length) % tabs.length;
    event.preventDefault();
    tabs[next].focus();
    tabs[next].click();
  }
}
