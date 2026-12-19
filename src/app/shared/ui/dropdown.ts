import { Directive, ElementRef, contentChild, forwardRef, inject, signal } from '@angular/core';

let nextId = 0;

/**
 * A button that opens a panel under it (menus in the bar, the genre filter): the WAI-ARIA
 * disclosure pattern. It closes on Escape (focus returns to the button), on a click outside,
 * when focus moves elsewhere, and after a link in the panel was followed.
 *
 * ```html
 * <div bbDropdown>
 *   <button type="button" bbDropdownTrigger>…</button>
 *   <div bbDropdownPanel>…</div>
 * </div>
 * ```
 */
@Directive({
  selector: '[bbDropdown]',
  exportAs: 'bbDropdown',
  host: {
    class: 'bb-dd',
    '[class.open]': 'isOpen()',
    '(document:click)': 'onDocumentClick($event)',
    '(document:keydown.escape)': 'onEscape()',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class Dropdown {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = contentChild(forwardRef(() => DropdownTrigger));
  private readonly panel = contentChild(forwardRef(() => DropdownPanel));

  readonly panelId = `bb-dd-${++nextId}`;
  private readonly opened = signal(false);
  readonly isOpen = this.opened.asReadonly();

  toggle(): void {
    this.opened.update((open) => !open);
  }

  open(focusFirst = false): void {
    this.opened.set(true);
    // the panel becomes visible with the class, after this change is rendered
    if (focusFirst) setTimeout(() => this.panel()?.focusFirst());
  }

  /** `restoreFocus`: the button gets focus back, so it is not lost with the panel. */
  close(restoreFocus = false): void {
    if (!this.opened()) return;
    this.opened.set(false);
    if (restoreFocus) this.trigger()?.focus();
  }

  protected onDocumentClick(event: Event): void {
    const target = event.target as Element;
    if (!this.host.contains(target) || target.closest('a[href]')) this.close();
  }

  protected onEscape(): void {
    this.close(true);
  }

  protected onFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget as Node | null;
    if (next && !this.host.contains(next)) this.close();
  }
}

/** The button of a {@link Dropdown}. Down arrow opens the panel and moves into it. */
@Directive({
  selector: 'button[bbDropdownTrigger]',
  host: {
    class: 'bb-dd-trigger',
    '[attr.aria-expanded]': 'dropdown.isOpen()',
    '[attr.aria-controls]': 'dropdown.panelId',
    '(click)': 'dropdown.toggle()',
    '(keydown.arrowdown)': '$event.preventDefault(); dropdown.open(true)',
  },
})
export class DropdownTrigger {
  protected readonly dropdown = inject(Dropdown);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  focus(): void {
    this.host.focus();
  }
}

/** The panel of a {@link Dropdown}. Up and Down move between its links and buttons. */
@Directive({
  selector: '[bbDropdownPanel]',
  host: {
    class: 'bb-dd-panel',
    '[id]': 'dropdown.panelId',
    '(keydown.arrowdown)': 'move($event, 1)',
    '(keydown.arrowup)': 'move($event, -1)',
  },
})
export class DropdownPanel {
  protected readonly dropdown = inject(Dropdown);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  focusFirst(): void {
    this.host
      .querySelector<HTMLElement>('input:checked, [aria-pressed="true"], a, button')
      ?.focus();
  }

  protected move(event: Event, step: 1 | -1): void {
    // a radio group moves with the arrows by itself
    if ((event.target as Element).matches('input')) return;
    const items = [...this.host.querySelectorAll<HTMLElement>('a, button')];
    const at = items.indexOf(event.target as HTMLElement);
    if (at < 0) return;
    event.preventDefault();
    items[(at + step + items.length) % items.length].focus();
  }
}

export const DROPDOWN = [Dropdown, DropdownTrigger, DropdownPanel] as const;
