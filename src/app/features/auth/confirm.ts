import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';

import { Account } from '../../core/auth/account';
import { authProblem } from '../../shared/forms/auth-problem';
import { Toasts } from '../../shared/ui/toast';
import { Doorway } from './doorway';

/**
 * The link of the confirmation email leads here (through /auth/callback in server.ts). It waits
 * for a click: some mail programs open every link by themselves, and the token works once.
 */
@Component({
  selector: 'app-confirm',
  imports: [Doorway],
  template: `
    <app-doorway>
      <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@confirm.title">
        Još samo jedan klik
      </h1>
      <p class="mt-3 text-[15px] text-muted" i18n="@@confirm.body">
        Potvrdi email adresu i tvoj nalog je spreman.
      </p>
      @if (problem(); as message) {
        <p class="bb-notice" data-tone="error" role="alert">{{ message }}</p>
      }
      <button
        type="button"
        class="bb-btn bb-btn-primary mt-6 w-full"
        [disabled]="busy()"
        (click)="confirm()"
        i18n="@@confirm.submit"
      >
        Potvrdi adresu
      </button>
    </app-doorway>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Confirm {
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  /** Query parameter. */
  readonly token = input<string>();

  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    try {
      const token = this.token();
      const result = token ? await this.account.confirmEmail(token) : null;
      if (result?.ok) {
        this.toasts.show($localize`:@@confirm.done:Email adresa je potvrđena.`);
        await this.router.navigateByUrl('/', { replaceUrl: true });
      } else if (!result || result.code === 'otp_expired') {
        // used, expired or cut off: sign-in says so and sends a new one
        await this.router.navigate(['/login'], {
          queryParams: { confirmed: 'failed' },
          replaceUrl: true,
        });
      } else {
        this.problem.set(authProblem(result.code));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
