import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';

import { Profiles } from '../../core/profiles/profiles';
import { usernameSchema } from '../../core/validation/schemas';
import { Logo } from '../../shared/ui/logo';
import { Toasts } from '../../shared/ui/toast';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

/** A signed-in reader without a username (it was taken at sign-up) chooses one here. */
@Component({
  selector: 'app-welcome',
  imports: [ReactiveFormsModule, Logo],
  template: `
    <main class="sheet bb-paper">
      <bb-logo />
      <h1 class="mt-8.5 text-[34px] font-semibold tracking-[-0.025em]" i18n="@@welcome.title">
        Izaberi korisničko ime
      </h1>
      <p class="mt-3 text-[15px] text-muted" i18n="@@welcome.body">
        Po njemu te drugi čitaoci pronalaze, a čini i adresu tvog profila.
      </p>
      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <label class="bb-field">
          <span i18n="@@auth.username">Korisničko ime</span>
          <input
            id="welcome-username"
            formControlName="username"
            autocomplete="username"
            autocapitalize="none"
            spellcheck="false"
            [attr.aria-invalid]="!!errorOf(form.controls.username) || taken()"
            aria-describedby="welcome-username-hint"
          />
          @if (taken()) {
            <small id="welcome-username-hint" class="bb-error" i18n="@@welcome.usernameTaken">
              Ovo korisničko ime je zauzeto.
            </small>
          } @else if (errorOf(form.controls.username); as message) {
            <small id="welcome-username-hint" class="bb-error">{{ message }}</small>
          } @else {
            <small id="welcome-username-hint" i18n="@@auth.username.hint"
              >Vidi se na tvom javnom profilu; adresa profila koristi mala slova.</small
            >
          }
        </label>
        @if (failed()) {
          <p class="bb-notice" data-tone="error" role="alert" i18n="@@welcome.error">
            Nešto nije u redu. Probaj ponovo za koji trenutak.
          </p>
        }
        <button
          class="bb-btn bb-btn-primary mt-6 w-full py-3"
          type="submit"
          [disabled]="busy()"
          i18n="@@welcome.submit"
        >
          Sačuvaj
        </button>
      </form>
    </main>
  `,
  styleUrl: './auth-page.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Welcome {
  private readonly profiles = inject(Profiles);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);

  protected readonly errorOf = errorOf;
  protected readonly busy = signal(false);
  protected readonly taken = signal(false);
  protected readonly failed = signal(false);
  protected readonly form = inject(NonNullableFormBuilder).group({
    username: ['', zodValidator(usernameSchema)],
  });

  protected async submit(): Promise<void> {
    this.form.markAllAsTouched();
    this.taken.set(false);
    this.failed.set(false);
    const parsed = usernameSchema.safeParse(this.form.controls.username.value);
    if (!parsed.success || this.busy()) return;

    this.busy.set(true);
    const result = await this.profiles.setUsername(parsed.data);
    this.busy.set(false);
    if (!result.ok) {
      this.taken.set(result.code === 'taken');
      this.failed.set(result.code === 'failed');
      return;
    }
    this.toasts.show($localize`:@@welcome.saved:Korisničko ime je sačuvano.`);
    await this.router.navigateByUrl('/');
  }
}
