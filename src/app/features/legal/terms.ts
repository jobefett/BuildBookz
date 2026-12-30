import { ChangeDetectionStrategy, Component } from '@angular/core';

import { PartsNav, type Part } from './parts-nav';

/** "Uslovi korišćenja": the rules a reader accepts with an account. */
@Component({
  selector: 'app-terms',
  imports: [PartsNav],
  templateUrl: './terms.html',
  styleUrl: './legal.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Terms {
  protected readonly parts: readonly Part[] = [
    { id: 'about', title: $localize`:@@terms.about:O sajtu` },
    { id: 'account', title: $localize`:@@terms.account:Nalog` },
    { id: 'content', title: $localize`:@@terms.content:Šta pišeš` },
    { id: 'trades', title: $localize`:@@terms.trades:Razmene i susreti` },
    { id: 'reports', title: $localize`:@@terms.reports:Neprikladan sadržaj` },
    { id: 'limits', title: $localize`:@@terms.limits:Šta ne možemo da obećamo` },
    { id: 'changes', title: $localize`:@@terms.changes:Ako se nešto promeni` },
    { id: 'law', title: $localize`:@@terms.law:Zakon i jezik` },
  ];
}
