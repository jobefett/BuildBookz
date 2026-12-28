import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { Dialog } from '@angular/cdk/dialog';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Account, type AuthErrorCode } from '../../core/auth/account';
import { Auth } from '../../core/auth/auth';
import type { AppLang } from '../../core/i18n/locale';
import { emailSchema, passwordSchema, typedPasswordSchema } from '../../core/validation/schemas';
import { authProblem } from '../../shared/forms/auth-problem';
import { HumanCheck } from '../../shared/forms/human-check';
import { PasswordField } from '../../shared/forms/password-field';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';
import { Toasts } from '../../shared/ui/toast';

type Part = 'email' | 'password';

const field = (schema: Parameters<typeof zodValidator>[0]) =>
  new FormControl('', { nonNullable: true, validators: zodValidator(schema) });

/** "Account": the email address, the password, the language of the emails, and the way out. */
@Component({
  selector: 'app-account-page',
  imports: [ReactiveFormsModule, RouterLink, HumanCheck, PasswordField],
  templateUrl: './account-page.html',
  styleUrl: './account-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountPage {
  private readonly account = inject(Account);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly auth = inject(Auth);
  /** In the form for the password. */
  private readonly human = viewChild(HumanCheck);

  protected readonly errorOf = errorOf;
  private readonly details = resource({
    loader: async () => {
      const details = await this.account.details();
      if (!details) {
        await this.router.navigate(['/login'], { queryParams: { next: '/account' } });
      }
      return details;
    },
  });
  /** Without an answer the page still works; it only does not say what is set. */
  protected readonly known = computed(() =>
    this.details.hasValue() ? this.details.value() : undefined,
  );
  protected readonly langs: readonly { code: AppLang; name: string }[] = [
    { code: 'en', name: 'English' },
    { code: 'sr', name: 'Srpski' },
  ];

  /** One form at a time; the rest of the page only says what is set. */
  protected readonly open = signal<Part | null>(null);
  protected readonly busy = signal(false);
  protected readonly problem = signal('');
  protected readonly wrongCurrent = signal(false);

  protected readonly email = field(emailSchema);
  protected readonly current = field(typedPasswordSchema);
  protected readonly fresh = field(passwordSchema);

  protected show(part: Part | null): void {
    const was = this.open();
    for (const control of [this.email, this.current, this.fresh]) control.reset();
    this.refuse(null);
    this.open.set(part);
    // to the first field, and back to the button of the part that was open
    const next = part ? 'form input' : `[aria-labelledby="account-${was}"] .now button`;
    this.focus(next);
  }

  protected async changeEmail(event: Event): Promise<void> {
    event.preventDefault();
    this.email.markAsTouched();
    if (this.email.invalid) return this.focus('#account-new-email');
    await this.sendLinks(emailSchema.parse(this.email.value));
  }

  protected async sendLinks(address: string): Promise<void> {
    await this.run(async () => {
      const result = await this.account.changeEmail(address);
      if (!result.ok) return this.refuse(result.code, '#account-new-email');
      if (this.open()) this.show(null);
      this.toasts.show($localize`:@@account.email.sent:Linkovi su poslati na obe adrese.`);
      this.details.reload();
    });
  }

  protected async changePassword(event: Event): Promise<void> {
    event.preventDefault();
    this.current.markAsTouched();
    this.fresh.markAsTouched();
    if (this.current.invalid) return this.focus('#account-current');
    if (this.fresh.invalid) return this.focus('#account-fresh');
    await this.run(async () => {
      const human = await this.human()?.token();
      const result = await this.account.changePassword(this.current.value, this.fresh.value, human);
      if (!result.ok) {
        const wrong = result.code === 'wrong_password';
        return this.refuse(result.code, wrong ? '#account-current' : '#account-fresh');
      }
      this.show(null);
      this.toasts.show($localize`:@@auth.newPassword.saved:Lozinka je promenjena.`);
    });
  }

  protected async setLang(lang: AppLang): Promise<void> {
    const now = this.known();
    if (!now || now.lang === lang) return;
    await this.run(async () => {
      if (await this.account.setEmailLang(lang)) {
        this.details.set({ ...now, lang });
        this.toasts.show($localize`:@@account.lang.saved:Jezik mejlova je sačuvan.`);
      } else {
        this.toasts.show(authProblem('unknown'));
      }
    });
  }

  protected async openDelete(): Promise<void> {
    // loaded only now: most visits never delete anything
    const { DeleteAccountDialog } = await import('./delete-account-dialog');
    if (this.destroyRef.destroyed || this.dialog.openDialogs.length) return;
    this.dialog.open(DeleteAccountDialog, {
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'delete-account-title',
      autoFocus: 'dialog',
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.refuse(null);
    try {
      await work();
    } finally {
      this.busy.set(false);
    }
  }

  private refuse(code: AuthErrorCode | null, focus?: string): void {
    this.problem.set(code ? authProblem(code) : '');
    this.wrongCurrent.set(code === 'wrong_password');
    if (focus) this.focus(focus);
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}
