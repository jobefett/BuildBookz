import type { LookupFailure } from './lookup-function';

/** Thrown by a loader, so that the page can say more than "it failed". */
export class LookupProblem extends Error {
  constructor(readonly failure: LookupFailure) {
    super(failure.code);
  }
}

/** What to tell the reader when lookup-book refused; `otherwise` for what has no words of its own. */
export function lookupProblem(failure: Pick<LookupFailure, 'code' | 'wait'>, otherwise: string) {
  if (failure.code === 'unavailable') {
    return $localize`:@@addBook.error.unavailable:Izvor knjiga trenutno ne odgovara. Pokušaj kasnije.`;
  }
  return failure.code === 'too_many' ? tooMany(failure.wait) : otherwise;
}

/** The words for a loader that was refused because the reader asked too much; null otherwise. */
export function tooManyOf(error: unknown): string | null {
  const failure = error instanceof LookupProblem ? error.failure : null;
  return failure?.code === 'too_many' ? tooMany(failure.wait) : null;
}

function tooMany(wait: number | undefined): string {
  const minutes = Math.max(1, Math.ceil((wait ?? 0) / 60));
  return minutes < 60
    ? $localize`:@@lookup.tooMany.minutes:Previše zahteva za kratko vreme. Nastavi za oko ${minutes}:minutes: min.`
    : $localize`:@@lookup.tooMany.hours:Previše zahteva za kratko vreme. Nastavi za oko ${Math.round(minutes / 60)}:hours: h.`;
}
