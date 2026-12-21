import type { FailReason } from '../../core/social/trades';

/** The reasons as the reader chooses one ("Šta se desilo?"). */
export const FAIL_CHOICES: Record<FailReason, { label: string; hint?: string }> = {
  condition: { label: $localize`:@@trades.fail.condition:Knjiga nije u opisanom stanju` },
  wrong_book: {
    label: $localize`:@@trades.fail.wrongBook:Nije ta knjiga`,
    hint: $localize`:@@trades.fail.wrongBook.hint:Drugo izdanje ili druga knjiga.`,
  },
  no_show: { label: $localize`:@@trades.fail.noShow:Drugi čitalac nije došao` },
  quit: { label: $localize`:@@trades.fail.quit:Odustajem` },
  other: { label: $localize`:@@trades.fail.other:Drugo` },
};

/** A reason as both readers see it on the ticket, quoted; "other" is the reader's own words. */
export function failText(reason: FailReason, note: string | null): string {
  switch (reason) {
    case 'condition':
      return $localize`:@@trades.failed.condition:Knjiga nije u opisanom stanju.`;
    case 'wrong_book':
      return $localize`:@@trades.failed.wrongBook:Nije ta knjiga: drugo izdanje ili druga knjiga.`;
    case 'no_show':
      return $localize`:@@trades.failed.noShow:Drugi čitalac nije došao.`;
    case 'quit':
      return $localize`:@@trades.failed.quit:Odustajem.`;
    default:
      return note ?? '';
  }
}
