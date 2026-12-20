import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Shown to guests on "My profile" (signed-in readers are sent to their public profile). */
@Component({
  selector: 'app-my-profile',
  imports: [RouterLink],
  template: `
    <h1 class="bb-title" i18n="@@nav.profile">Moj profil</h1>
    <p class="bb-sub" i18n="@@profile.mine.sub">Ko si i šta čitaš.</p>
    <div class="mt-10 max-w-[460px] text-muted">
      <p i18n="@@profile.mine.guest">
        Ovde vidiš svoj profil kad se prijaviš. Kao gost i dalje možeš da pregledaš knjige i
        čitaoce.
      </p>
      <a
        class="bb-btn bb-btn-primary mt-4"
        routerLink="/login"
        [queryParams]="{ next: '/profile' }"
        i18n="@@menu.signIn"
        >Prijavi se</a
      >
    </div>
  `,
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyProfile {}
