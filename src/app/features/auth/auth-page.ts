import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Account, type AuthErrorCode } from '../../core/auth/account';
import { safeNext } from '../../core/auth/guards';
import { Profiles } from '../../core/profiles/profiles';
import {
  emailSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from '../../core/validation/schemas';
import { Toasts } from '../../shared/ui/toast';
import { aboutNewPassword, authProblem } from '../../shared/forms/auth-problem';
import { HumanCheck } from '../../shared/forms/human-check';
import { PasswordField } from '../../shared/forms/password-field';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';
import { Doorway } from './doorway';

type Mode = 'login' | 'register';

/** Sign-in and registration on one panel (two tabs, two addresses: /login and /register). */
@Component({
  selector: 'app-auth-page',
  imports: [ReactiveFormsModule, RouterLink, Doorway, HumanCheck, PasswordField],
  templateUrl: './auth-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPage {
  private readonly account = inject(Account);
  private readonly profiles = inject(Profiles);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  /** Route data. */
  readonly mode = input<Mode>('login');
  /** Query parameters. */
  readonly next = input<string>();
  readonly confirmed = input<string>();

  /** In the form, and on "Check your email" for sending the link again. */
  private readonly human = viewChild.required(HumanCheck);

  protected readonly errorOf = errorOf;
  protected readonly busy = signal(false);
  protected readonly error = signal<AuthErrorCode | 'taken' | null>(null);
  /** What the notice above the button says; a refused new password is told under its field. */
  protected readonly problem = computed(() => {
    const code = this.error();
    return code && code !== 'taken' && !aboutNewPassword(code) ? authProblem(code) : '';
  });
  /** The address waiting for confirmation after registration (or a refused sign-in). */
  protected readonly pendingEmail = signal<string | null>(null);
  protected readonly resent = signal(false);
  protected readonly registered = signal(false);

  protected readonly title = computed(() =>
    this.mode() === 'login'
      ? $localize`:@@auth.login.title:Tvoja polica te čeka`
      : $localize`:@@auth.register.title:Napravi nalog`,
  );

  private readonly fb = inject(NonNullableFormBuilder);
  protected readonly form = this.fb.group({
    username: ['', zodValidator(usernameSchema)],
    email: ['', zodValidator(emailSchema)],
    password: [''],
  });

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    const register = this.mode() === 'register';
    const values = this.form.getRawValue();
    const parsed = register ? signUpSchema.safeParse(values) : signInSchema.safeParse(values);

    this.form.markAllAsTouched();
    this.markPassword(register);
    if (!parsed.success) {
      const first = parsed.error.issues[0]?.path[0];
      this.toField(String(first));
      return;
    }

    this.busy.set(true);
    try {
      if (register) {
        const data = signUpSchema.parse(values);
        if (await this.profiles.usernameTaken(data.username)) {
          this.error.set('taken');
          return;
        }
        const result = await this.account.signUp(
          data.email,
          data.password,
          data.username,
          values.username,
          await this.human().token(),
        );
        if (!result.ok) {
          this.error.set(result.code);
          if (aboutNewPassword(result.code)) this.toField('password');
          return;
        }
        this.registered.set(true);
        this.pendingEmail.set(data.email);
      } else {
        const data = signInSchema.parse(values);
        const result = await this.account.signIn(
          data.email,
          data.password,
          await this.human().token(),
        );
        if (!result.ok) {
          this.error.set(result.code);
          if (result.code === 'email_not_confirmed') this.pendingEmail.set(data.email);
          return;
        }
        this.toasts.show($localize`:@@auth.signedIn:Prijava je uspela.`);
        await this.router.navigateByUrl(safeNext(this.next()));
      }
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend(): Promise<void> {
    const email = this.pendingEmail();
    if (!email || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const result = await this.account.resendConfirmation(email, await this.human().token());
    this.busy.set(false);
    if (result.ok) this.resent.set(true);
    else this.error.set(result.code);
  }

  protected passwordError(): string {
    const code = this.error();
    const refused = code && code !== 'taken' && aboutNewPassword(code) ? authProblem(code) : '';
    return errorOf(this.form.controls.password) || refused;
  }

  private toField(name: string): void {
    document.getElementById(`auth-${name}`)?.focus();
  }

  /** Registration needs a strong password, sign-in only a non-empty one. */
  private markPassword(register: boolean): void {
    const control = this.form.controls.password;
    const schema = register ? signUpSchema.shape.password : signInSchema.shape.password;
    control.setValidators(zodValidator(schema));
    control.updateValueAndValidity();
  }
}
