import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Doorway } from './doorway';

/** After an account was deleted. */
@Component({
  selector: 'app-goodbye',
  imports: [RouterLink, Doorway],
  template: `
    <app-doorway>
      <h1 class="text-[34px] leading-[1.12] tracking-[-0.022em]" i18n="@@goodbye.title">
        Nalog je obrisan
      </h1>
      <p class="mt-3 text-[15px] text-muted" i18n="@@goodbye.body">
        Tvoj profil, police, recenzije i poruke više ne postoje. Knjige i dalje možeš da pregledaš
        kao gost.
      </p>
      <a class="bb-btn bb-btn-primary mt-6 w-full" routerLink="/" i18n="@@goodbye.home"
        >Na početnu</a
      >
    </app-doorway>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Goodbye {}
