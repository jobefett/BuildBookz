import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Auth, type AuthErrorCode } from '../../core/auth/auth';
import { safeNext } from '../../core/auth/guards';
import { Profiles } from '../../core/profiles/profiles';
import {
  emailSchema,
  signInSchema,
  signUpSchema,
  usernameSchema,
} from '../../core/validation/schemas';
import { Logo } from '../../shared/ui/logo';
import { Toasts } from '../../shared/ui/toast';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

type Mode = 'login' | 'register';

/** Sign-in and registration on one paper sheet (two tabs, two addresses: /login and /register). */
@Component({
  selector: 'app-auth-page',
  imports: [ReactiveFormsModule, RouterLink, Logo],
  templateUrl: './auth-page.html',
  styleUrl: './auth-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthPage {
  private readonly auth = inject(Auth);
  private readonly profiles = inject(Profiles);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  /** Route data. */
  readonly mode = input<Mode>('login');
  /** Query parameters. */
  readonly next = input<string>();
  readonly confirmed = input<string>();

  protected readonly errorOf = errorOf;
  protected readonly busy = signal(false);
  protected readonly error = signal<AuthErrorCode | 'taken' | null>(null);
  /** The address waiting for confirmation after registration (or a refused sign-in). */
  protected readonly pendingEmail = signal<string | null>(null);
  protected readonly resent = signal(false);
  protected readonly registered = signal(false);

  protected readonly title = computed(() =>
    this.mode() === 'login'
      ? $localize`:@@auth.login.title:Dobro došao nazad`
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
      document.querySelector<HTMLInputElement>(`#auth-${String(first)}`)?.focus();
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
        const result = await this.auth.signUp(
          data.email,
          data.password,
          data.username,
          values.username,
        );
        if (!result.ok) {
          this.error.set(result.code);
          return;
        }
        this.registered.set(true);
        this.pendingEmail.set(data.email);
      } else {
        const data = signInSchema.parse(values);
        const result = await this.auth.signIn(data.email, data.password);
        if (!result.ok) {
          this.error.set(result.code);
          if (result.code === 'email_not_confirmed') this.pendingEmail.set(data.email);
          return;
        }
        this.toasts.show($localize`:@@auth.signedIn:Prijavljen si.`);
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
    const result = await this.auth.resendConfirmation(email);
    this.busy.set(false);
    if (result.ok) this.resent.set(true);
    else this.error.set(result.code);
  }

  protected passwordError(): string {
    return errorOf(this.form.controls.password);
  }

  /** Registration needs a strong password, sign-in only a non-empty one. */
  private markPassword(register: boolean): void {
    const control = this.form.controls.password;
    const schema = register ? signUpSchema.shape.password : signInSchema.shape.password;
    control.setValidators(zodValidator(schema));
    control.updateValueAndValidity();
  }
}
