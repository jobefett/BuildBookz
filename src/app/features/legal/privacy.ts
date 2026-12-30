import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PartsNav, type Part } from './parts-nav';

/** "Privatnost": what the site keeps about a reader, who sees it and how it is deleted. */
@Component({
  selector: 'app-privacy',
  imports: [PartsNav],
  templateUrl: './privacy.html',
  styleUrl: './legal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Privacy {
  protected readonly parts: readonly Part[] = [
    { id: 'who', title: $localize`:@@privacy.who:Ko vodi sajt` },
    { id: 'what', title: $localize`:@@privacy.what:Šta čuvamo i ko to vidi` },
    { id: 'why', title: $localize`:@@privacy.why:Zašto ih čuvamo` },
    { id: 'others', title: $localize`:@@privacy.others:Ko još učestvuje` },
    { id: 'how-long', title: $localize`:@@privacy.how-long:Koliko dugo` },
    { id: 'cookies', title: $localize`:@@privacy.cookies:Kolačići` },
    { id: 'rights', title: $localize`:@@privacy.rights:Tvoja prava` },
    { id: 'under-15', title: $localize`:@@privacy.under-15:Ako imaš manje od 15 godina` },
    { id: 'changes', title: $localize`:@@privacy.changes:Izmene` },
  ];
}
