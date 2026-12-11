import {
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  computed,
  forwardRef,
  input,
  model,
  signal,
  viewChildren,
} from '@angular/core';
import { type ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';

const STARS = [1, 2, 3, 4, 5] as const;

/**
 * An editable 1–5 star rating: a radio group (WAI-ARIA pattern). Tab reaches the chosen star
 * (or the first one), arrows and Home/End move and choose, Space/Enter and clicks choose;
 * hovering previews. Use it with `[(value)]` or as a Reactive Forms control.
 */
@Component({
  selector: 'bb-rating-input',
  template: `
    @for (star of stars; track star) {
      <button
        #star
        type="button"
        role="radio"
        class="inline-grid size-9 place-items-center text-[26px] leading-none transition-[color,transform] duration-150 enabled:hover:scale-125 disabled:cursor-default disabled:opacity-60"
        [class.text-accent]="star <= shown()"
        [class.text-star-empty]="star > shown()"
        [attr.aria-checked]="star === value()"
        [attr.aria-label]="starLabel(star)"
        [tabIndex]="star === (value() ?? 1) ? 0 : -1"
        [disabled]="isDisabled()"
        (click)="choose(star)"
        (keydown)="onKey($event, star)"
        (mouseenter)="hover.set(star)"
      >
        <span aria-hidden="true">★</span>
      </button>
    }
  `,
  host: {
    role: 'radiogroup',
    class: 'inline-flex -mx-1.5 align-middle',
    '[attr.aria-label]': 'label()',
    '[attr.aria-disabled]': 'isDisabled() || null',
    '(mouseleave)': 'hover.set(null)',
    '(focusout)': 'onTouched()',
  },
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => RatingInput), multi: true },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatingInput implements ControlValueAccessor {
  /** The chosen rating; null until the reader picks one. */
  readonly value = model<number | null>(null);
  /** Accessible name of the group, e.g. "Tvoja ocena". */
  readonly label = input.required<string>();
  readonly disabled = input(false);

  protected readonly stars = STARS;
  protected readonly hover = signal<number | null>(null);
  protected readonly shown = computed(() => this.hover() ?? this.value() ?? 0);
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  private readonly buttons = viewChildren<ElementRef<HTMLButtonElement>>('star');

  private onChange: (value: number | null) => void = () => undefined;
  protected onTouched: () => void = () => undefined;

  protected starLabel(star: number): string {
    return $localize`:@@rating.star:${star}:rating: od 5`;
  }

  protected choose(star: number): void {
    if (this.isDisabled()) return;
    if (star !== this.value()) {
      this.value.set(star);
      this.onChange(star);
    }
  }

  protected onKey(event: KeyboardEvent, star: number): void {
    const next: Record<string, number> = {
      ArrowRight: Math.min(5, star + 1),
      ArrowUp: Math.min(5, star + 1),
      ArrowLeft: Math.max(1, star - 1),
      ArrowDown: Math.max(1, star - 1),
      Home: 1,
      End: 5,
    };
    const target = next[event.key];
    if (target === undefined) return;
    event.preventDefault();
    this.choose(target);
    this.buttons()[target - 1]?.nativeElement.focus();
  }

  writeValue(value: number | null): void {
    this.value.set(value);
  }

  registerOnChange(fn: (value: number | null) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }
}
