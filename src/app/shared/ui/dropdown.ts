import {
  DestroyRef,
  Directive,
  ElementRef,
  contentChild,
  forwardRef,
  inject,
  signal,
} from '@angular/core';

let nextId = 0;

/** The mouse may cross another button on its way into the open panel; this long it is ignored. */
const PAUSE_MS = 90;
/** A click this soon after the mouse opened a panel means "open", not "close it again". */
const SAME_MOVE_MS = 600;

/**
 * Dropdowns side by side, like a menu bar: once one is open, moving the mouse to the next button
 * opens that one instead, without another click.
 */
@Directive({ selector: '[bbDropdownGroup]' })
export class DropdownGroup {
  private readonly members = new Set<Dropdown>();

  add(dropdown: Dropdown): void {
    this.members.add(dropdown);
    inject(DestroyRef).onDestroy(() => this.members.delete(dropdown));
  }

  /** The open dropdown, when it is not `next`. */
  openBeside(next: Dropdown): Dropdown | undefined {
    return [...this.members].find((dropdown) => dropdown !== next && dropdown.isOpen());
  }
}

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
  private readonly group = inject(DropdownGroup, { optional: true });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private openedByMouse = -SAME_MOVE_MS;

  constructor() {
    this.group?.add(this);
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  toggle(): void {
    clearTimeout(this.timer);
    if (performance.now() - this.openedByMouse < SAME_MOVE_MS) return;
    this.opened.update((open) => !open);
  }

  /** The mouse is over the button: it takes over from the open dropdown of the group. */
  hover(event: PointerEvent): void {
    if (event.pointerType !== 'mouse' || !this.group?.openBeside(this)) return;
    this.timer = setTimeout(() => {
      const open = this.group?.openBeside(this);
      if (!open) return;
      // the focus must not stay in a panel that is closed
      if (open.hasFocus()) this.trigger()?.focus();
      open.close();
      this.openedByMouse = performance.now();
      this.opened.set(true);
    }, PAUSE_MS);
  }

  unhover(): void {
    clearTimeout(this.timer);
  }

  private hasFocus(): boolean {
    return this.host.contains(this.host.ownerDocument.activeElement);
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
    '(pointerenter)': 'dropdown.hover($event)',
    '(pointerleave)': 'dropdown.unhover()',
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

export const DROPDOWN = [Dropdown, DropdownGroup, DropdownTrigger, DropdownPanel] as const;
