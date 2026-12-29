import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Account, type AuthErrorCode } from '../../core/auth/account';
import { passwordSchema } from '../../core/validation/schemas';
import { aboutNewPassword, authProblem } from '../../shared/forms/auth-problem';
import { PasswordField } from '../../shared/forms/password-field';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';
import { Toasts } from '../../shared/ui/toast';
import { Doorway } from './doorway';

/**
 * The link of "Forgot your password?" (supabase/templates/recovery.html). It works once, so it
 * is used only when the new password is saved: some mail programs open every link themselves.
 */
@Component({
  selector: 'app-new-password',
  imports: [RouterLink, Doorway, PasswordField],
  template: `
    <app-doorway>
      @if (expired()) {
        <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@link.expired.title">
          Link više ne važi
        </h1>
        <p class="mt-3 text-[15px] text-muted" i18n="@@newPassword.expired">
          Link za novu lozinku radi jednom i važi ograničeno vreme. Zatraži novi.
        </p>
        <a
          class="bb-btn bb-btn-primary mt-6 w-full"
          routerLink="/forgot-password"
          i18n="@@newPassword.again"
          >Zatraži novi link</a
        >
        <p class="mt-6 text-center text-[13px]">
          <a class="bb-link" routerLink="/login" i18n="@@auth.backToLogin">Nazad na prijavu</a>
        </p>
      } @else {
        <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@newPassword.title">
          Izaberi novu lozinku
        </h1>
        <p class="mt-3 text-[15px] text-muted" i18n="@@newPassword.body">
          Posle toga prijava važi samo na ovom uređaju, a svi ostali se odjavljuju.
        </p>
        <form (submit)="save($event)" novalidate>
          <bb-password-field
            fieldId="new-password"
            [control]="password"
            [isNew]="true"
            i18n-label="@@auth.newPassword"
            label="Nova lozinka"
            [error]="errorOf(password) || refused()"
          />
          @if (problem(); as message) {
            <p class="bb-notice" data-tone="error" role="alert">{{ message }}</p>
          }
          <button
            type="submit"
            class="bb-btn bb-btn-primary mt-6 w-full"
            [disabled]="busy()"
            i18n="@@auth.newPassword.save"
          >
            Sačuvaj lozinku
          </button>
        </form>
      }
    </app-doorway>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewPassword {
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  /** Query parameter. */
  readonly token = input<string>();

  protected readonly errorOf = errorOf;
  protected readonly password = new FormControl('', {
    nonNullable: true,
    validators: zodValidator(passwordSchema),
  });
  protected readonly busy = signal(false);
  private readonly error = signal<AuthErrorCode | null>(null);
  protected readonly expired = computed(() => !this.token() || this.error() === 'otp_expired');
  protected readonly refused = computed(() => this.say(true));
  protected readonly problem = computed(() => this.say(false));

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    this.password.markAsTouched();
    if (this.busy()) return;
    if (this.password.invalid) return this.toField();
    this.busy.set(true);
    this.error.set(null);
    try {
      const result = await this.account.resetPassword(this.token() ?? '', this.password.value);
      if (result.ok) {
        this.toasts.show($localize`:@@auth.newPassword.saved:Lozinka je promenjena.`);
        await this.router.navigateByUrl('/', { replaceUrl: true });
      } else {
        this.error.set(result.code);
        if (aboutNewPassword(result.code)) this.toField();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private say(underField: boolean): string {
    const code = this.error();
    return code && aboutNewPassword(code) === underField ? authProblem(code) : '';
  }

  private toField(): void {
    document.getElementById('new-password')?.focus();
  }
}
