import { tooManyText } from '../data/too-many-text';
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
  return failure.code === 'too_many' ? tooManyText(failure.wait ?? 0) : otherwise;
}

/** The words for a loader that was refused because the reader asked too much; null otherwise. */
export function tooManyOf(error: unknown): string | null {
  const failure = error instanceof LookupProblem ? error.failure : null;
  return failure?.code === 'too_many' ? tooManyText(failure.wait ?? 0) : null;
}
