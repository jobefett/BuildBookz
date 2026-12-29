import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { type FormControl, ReactiveFormsModule } from '@angular/forms';

/**
 * A password with "Show", so that a new one is typed once and not twice. What stands in the
 * element goes to the right of the label ("Forgot your password?").
 */
@Component({
  selector: 'bb-password-field',
  imports: [ReactiveFormsModule],
  template: `
    <div class="bb-field relative">
      <span
        ><label [attr.for]="fieldId()">{{ label() }}</label></span
      >
      <div class="relative grid">
        <input
          class="pr-20!"
          [id]="fieldId()"
          [type]="shown() ? 'text' : 'password'"
          [formControl]="control()"
          [attr.autocomplete]="isNew() ? 'new-password' : 'current-password'"
          autocapitalize="none"
          spellcheck="false"
          [placeholder]="isNew() ? minimum : ''"
          [attr.aria-invalid]="!!error()"
          [attr.aria-describedby]="note() ? fieldId() + '-note' : null"
        />
        <button
          type="button"
          class="absolute top-1/2 right-1 h-9 -translate-y-1/2 rounded-bb px-3 text-[13px] text-muted hover:text-ink"
          [attr.aria-label]="shown() ? hideLabel : showLabel"
          (click)="shown.set(!shown())"
        >
          @if (shown()) {
            <ng-container i18n="@@password.hide">Sakrij</ng-container>
          } @else {
            <ng-container i18n="@@password.show">Prikaži</ng-container>
          }
        </button>
      </div>
      <!-- after the field, so that Tab goes from the email straight to the password -->
      <div class="absolute top-0 right-0 text-[13px]"><ng-content /></div>
      @if (note(); as text) {
        <small [id]="fieldId() + '-note'" [class.bb-error]="error()">{{ text }}</small>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordField {
  readonly control = input.required<FormControl<string>>();
  readonly fieldId = input.required<string>();
  readonly label = input.required<string>();
  /** A password that is being chosen, not one that exists already. */
  readonly isNew = input(false);
  readonly hint = input('');
  readonly error = input('');

  protected readonly shown = signal(false);
  protected readonly note = computed(() => this.error() || this.hint());

  protected readonly minimum = $localize`:@@auth.password.placeholder:najmanje 8 znakova`;
  protected readonly showLabel = $localize`:@@password.show.label:Prikaži lozinku`;
  protected readonly hideLabel = $localize`:@@password.hide.label:Sakrij lozinku`;
}
