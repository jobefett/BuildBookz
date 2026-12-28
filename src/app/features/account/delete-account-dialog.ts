import {
  ChangeDetectionStrategy,
  Component,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { DialogRef } from '@angular/cdk/dialog';
import { FormControl } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Account } from '../../core/auth/account';
import { typedPasswordSchema } from '../../core/validation/schemas';
import { authProblem } from '../../shared/forms/auth-problem';
import { HumanCheck } from '../../shared/forms/human-check';
import { PasswordField } from '../../shared/forms/password-field';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

/** Says exactly what goes, warns about trades that are agreed on, and asks for the password. */
@Component({
  selector: 'app-delete-account-dialog',
  imports: [RouterLink, HumanCheck, PasswordField],
  template: `
    <h2
      id="delete-account-title"
      class="text-[25px] leading-tight tracking-[-0.018em]"
      i18n="@@account.delete.title"
    >
      Obriši nalog
    </h2>
    <p class="mt-3" i18n="@@account.delete.lead">Ovo nestaje zauvek i ne može da se vrati:</p>
    <ul class="gone">
      <li i18n="@@account.delete.profile">profil i slika</li>
      @if (belongings.hasValue()) {
        @let has = belongings.value();
        @if (has.owned || has.wished) {
          <li i18n="@@account.delete.books">
            {has.owned, plural,
              one {{{ has.owned }} knjiga sa polica}
              few {{{ has.owned }} knjige sa polica}
              other {{{ has.owned }} knjiga sa polica}
            }
            i
            {has.wished, plural,
              one {{{ has.wished }} želja}
              few {{{ has.wished }} želje}
              other {{{ has.wished }} želja}
            }
          </li>
        }
        @if (has.reviews) {
          <li i18n="@@account.delete.reviews">
            {has.reviews, plural,
              one {{{ has.reviews }} ocena, zajedno sa recenzijom}
              few {{{ has.reviews }} ocene, zajedno sa recenzijama}
              other {{{ has.reviews }} ocena, zajedno sa recenzijama}
            }
          </li>
        }
      }
      @if (belongings.error()) {
        <li i18n="@@account.delete.shelves">sve sa polica, ocene i recenzije</li>
      }
      <li i18n="@@account.delete.messages">sve poruke i razmene, i kod drugih čitalaca</li>
    </ul>
    <p class="mt-3 text-sm text-muted" i18n="@@account.delete.catalogue">
      Same knjige ostaju u katalogu, bez tvog imena.
    </p>

    @if (belongings.hasValue() && belongings.value().agreed; as count) {
      <div class="bb-notice" role="note">
        <b class="font-semibold" i18n="@@account.delete.trades">{count, plural,
          one {Imaš {{ count }} dogovorenu razmenu koja nije završena.}
          few {Imaš {{ count }} dogovorene razmene koje nisu završene.}
          other {Imaš {{ count }} dogovorenih razmena koje nisu završene.}
        }</b>
        &ngsp;<ng-container i18n="@@account.delete.tradesHint"
          >Javi se prvo drugoj strani, jer sa nalogom nestaju i poruke.</ng-container
        >
        <a
          class="bb-link ml-1"
          routerLink="/trades/mine"
          (click)="ref.close()"
          i18n="@@nav.myTrades"
          >Moje razmene</a
        >
      </div>
    }

    <form (submit)="remove($event)" novalidate>
      <bb-password-field
        fieldId="delete-password"
        [control]="password"
        i18n-label="@@account.delete.password"
        label="Lozinka, za potvrdu"
        [error]="errorOf(password) || problem()"
      />
      <bb-human-check />
      <div class="mt-6 flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          class="bb-btn bb-btn-ghost"
          (click)="ref.close()"
          i18n="@@confirm.cancel"
        >
          Odustani
        </button>
        <button
          type="submit"
          class="bb-btn final"
          [disabled]="busy()"
          i18n="@@account.delete.submit"
        >
          Obriši zauvek
        </button>
      </div>
    </form>
  `,
  styles: `
    .gone {
      display: grid;
      gap: 7px;
      margin-top: 12px;
    }
    .gone li {
      padding-left: 18px;
      background: linear-gradient(var(--bb-danger), var(--bb-danger)) 0 0.78em / 9px 2px no-repeat;
    }
    .final,
    .final:hover:not(:disabled) {
      border-color: var(--bb-danger);
      background: var(--bb-danger);
      color: var(--bb-bg);
    }
  `,
  host: { class: 'bb-dialog block w-full max-w-[480px]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DeleteAccountDialog {
  private readonly account = inject(Account);
  private readonly router = inject(Router);
  protected readonly ref = inject<DialogRef>(DialogRef);
  private readonly human = viewChild.required(HumanCheck);

  protected readonly errorOf = errorOf;
  protected readonly belongings = resource({ loader: () => this.account.belongings() });
  protected readonly password = new FormControl('', {
    nonNullable: true,
    validators: zodValidator(typedPasswordSchema),
  });
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  protected async remove(event: Event): Promise<void> {
    event.preventDefault();
    this.password.markAsTouched();
    if (this.busy()) return;
    if (this.password.invalid) return this.toPassword();
    this.busy.set(true);
    this.ref.disableClose = true;
    this.problem.set('');
    try {
      const result = await this.account.delete(this.password.value, await this.human().token());
      if (result.ok) {
        this.ref.close();
        // a full replacement: "Back" must not lead to a page of the account
        await this.router.navigateByUrl('/goodbye', { replaceUrl: true });
        return;
      }
      this.problem.set(authProblem(result.code));
      this.toPassword();
    } finally {
      this.busy.set(false);
      this.ref.disableClose = false;
    }
  }

  private toPassword(): void {
    document.getElementById('delete-password')?.focus();
  }
}
