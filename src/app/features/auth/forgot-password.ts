import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Account } from '../../core/auth/account';
import { emailSchema } from '../../core/validation/schemas';
import { authProblem } from '../../shared/forms/auth-problem';
import { HumanCheck } from '../../shared/forms/human-check';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';
import { Doorway } from './doorway';

/** "Forgot your password?": sends the link that opens /new-password. */
@Component({
  selector: 'app-forgot-password',
  imports: [ReactiveFormsModule, RouterLink, Doorway, HumanCheck],
  template: `
    <app-doorway>
      @if (asked(); as address) {
        <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@auth.checkEmail.title">
          Proveri email
        </h1>
        <p class="mt-3 text-[15px] text-muted" role="status" i18n="@@forgot.sent">
          Ako <b class="break-words text-ink">{{ address }}</b> ima nalog na sajtu, link za novu
          lozinku je na putu.
        </p>
        <p class="mt-3 text-[15px] text-muted" i18n="@@auth.checkEmail.hint">
          Ne vidiš poruku? Pogledaj i folder za neželjenu poštu.
        </p>
      } @else {
        <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@forgot.title">
          Zaboravljena lozinka
        </h1>
        <p class="mt-3 text-[15px] text-muted" i18n="@@forgot.body">
          Upiši email adresu naloga i poslaćemo ti link za novu lozinku.
        </p>
      }

      <form (submit)="submit($event)" novalidate>
        @if (!asked()) {
          <label class="bb-field">
            <span i18n="@@auth.email">Email</span>
            <input
              id="forgot-email"
              type="email"
              autocomplete="email"
              i18n-placeholder="@@auth.email.placeholder"
              placeholder="ime@primer.rs"
              [formControl]="email"
              [attr.aria-invalid]="!!errorOf(email)"
              aria-describedby="forgot-email-error"
            />
            @if (errorOf(email); as message) {
              <small id="forgot-email-error" class="bb-error">{{ message }}</small>
            }
          </label>
        }
        <bb-human-check />
        @if (problem(); as message) {
          <p class="bb-notice" data-tone="error" role="alert">{{ message }}</p>
        }
        @if (asked()) {
          <button type="submit" class="bb-btn mt-6" [disabled]="busy() || again()">
            @if (again()) {
              <ng-container i18n="@@auth.resent">Link je poslat ponovo</ng-container>
            } @else {
              <ng-container i18n="@@auth.resend">Pošalji link ponovo</ng-container>
            }
          </button>
        } @else {
          <button
            type="submit"
            class="bb-btn bb-btn-primary mt-6 w-full"
            [disabled]="busy()"
            i18n="@@forgot.submit"
          >
            Pošalji link
          </button>
        }
      </form>

      <p class="mt-6 text-center text-[13px]">
        <a class="bb-link" routerLink="/login" i18n="@@auth.backToLogin">Nazad na prijavu</a>
      </p>
    </app-doorway>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPassword {
  private readonly account = inject(Account);
  private readonly human = viewChild.required(HumanCheck);

  protected readonly errorOf = errorOf;
  protected readonly email = new FormControl('', {
    nonNullable: true,
    validators: zodValidator(emailSchema),
  });
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  /** The address the link went to, if it has an account: the page does not know that. */
  protected readonly asked = signal('');
  protected readonly again = signal(false);

  protected async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.email.markAsTouched();
    if (this.busy()) return;
    if (this.email.invalid) {
      document.getElementById('forgot-email')?.focus();
      return;
    }
    this.busy.set(true);
    this.problem.set('');
    try {
      const address = emailSchema.parse(this.email.value);
      const result = await this.account.askForPassword(address, await this.human().token());
      if (!result.ok) this.problem.set(authProblem(result.code));
      else if (this.asked()) this.again.set(true);
      else this.asked.set(address);
    } finally {
      this.busy.set(false);
    }
  }
}
