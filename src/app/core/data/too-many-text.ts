// Apart from too-many.ts, because the services of the first load need that one and no texts.

/** For requests of any kind: lookup-book, friends, trades. */
export function tooManyText(wait: number): string {
  const { minutes, hours } = roughly(wait);
  return hours
    ? $localize`:@@lookup.tooMany.hours:Previše zahteva za kratko vreme. Nastavi za oko ${hours}:hours: h.`
    : $localize`:@@lookup.tooMany.minutes:Previše zahteva za kratko vreme. Nastavi za oko ${minutes}:minutes: min.`;
}

export function tooManyMessagesText(wait: number): string {
  const { minutes, hours } = roughly(wait);
  return hours
    ? $localize`:@@messages.tooMany.hours:Previše poruka za kratko vreme. Nastavi za oko ${hours}:hours: h.`
    : $localize`:@@messages.tooMany.minutes:Previše poruka za kratko vreme. Nastavi za oko ${minutes}:minutes: min.`;
}

/** Whole minutes, and from an hour on whole hours. */
function roughly(wait: number): { minutes: number; hours: number } {
  const minutes = Math.max(1, Math.ceil(wait / 60));
  return { minutes, hours: minutes < 60 ? 0 : Math.round(minutes / 60) };
}
