import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { Account } from '../../core/auth/account';
import { authProblem } from '../../shared/forms/auth-problem';
import { Toasts } from '../../shared/ui/toast';
import { Doorway } from './doorway';

/**
 * One of the two links of a new email address (supabase/templates/email_change.html): the old
 * and the new address each confirm, in any order. Waits for a click, like /confirm.
 */
@Component({
  selector: 'app-confirm-email',
  imports: [RouterLink, Doorway],
  template: `
    <app-doorway>
      @switch (step()) {
        @case ('ask') {
          <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@confirmEmail.title">
            Promena email adrese
          </h1>
          <p class="mt-3 text-[15px] text-muted" i18n="@@confirmEmail.body">
            Potvrdi da želiš novu adresu za svoj nalog.
          </p>
          @if (problem(); as message) {
            <p class="bb-notice" data-tone="error" role="alert">{{ message }}</p>
          }
          <button
            type="button"
            class="bb-btn bb-btn-primary mt-6 w-full"
            [disabled]="busy()"
            (click)="confirm()"
            i18n="@@confirmEmail.submit"
          >
            Potvrdi promenu
          </button>
        }
        @case ('other') {
          <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@confirmEmail.other">
            Još jedna potvrda
          </h1>
          <p class="mt-3 text-[15px] text-muted" role="status" i18n="@@confirmEmail.other.body">
            Ova adresa je potvrđena. Otvori sada link koji smo poslali na drugu adresu i promena je
            gotova.
          </p>
        }
        @default {
          <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@link.expired.title">
            Link više ne važi
          </h1>
          <p class="mt-3 text-[15px] text-muted" i18n="@@confirmEmail.expired">
            Link za novu adresu radi jednom i važi ograničeno vreme. Novi možeš da zatražiš na
            stranici Nalog.
          </p>
          <a
            class="bb-btn bb-btn-primary mt-6 w-full"
            routerLink="/account"
            i18n="@@confirmEmail.toAccount"
            >Otvori Nalog</a
          >
        }
      }
    </app-doorway>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmEmail {
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  /** Query parameter. */
  readonly token = input<string>();

  protected readonly step = linkedSignal<'ask' | 'other' | 'expired'>(() =>
    this.token() ? 'ask' : 'expired',
  );
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  protected async confirm(): Promise<void> {
    const token = this.token();
    if (!token || this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      const result = await this.account.confirmChange(token);
      if (!result.ok) {
        if (result.code === 'otp_expired') this.step.set('expired');
        else this.problem.set(authProblem(result.code));
      } else if (result.done) {
        this.toasts.show($localize`:@@confirmEmail.done:Email adresa je promenjena.`);
        await this.router.navigateByUrl('/account', { replaceUrl: true });
      } else {
        this.step.set('other');
      }
    } finally {
      this.busy.set(false);
    }
  }
}
