/** What tells one edition of a book from another. */
export interface EditionFacts {
  publisher: string | null;
  published_year: number | null;
}

/** "Berkley, 1978"; null when the edition says neither. */
export function editionLine(edition: EditionFacts): string | null {
  return [edition.publisher, edition.published_year].filter(Boolean).join(', ') || null;
}

/** The same, for places that must name the edition: "Izdavač nije naveden, 1978". */
export function editionName(edition: EditionFacts): string {
  const publisher = edition.publisher ?? $localize`:@@edition.noPublisher:Izdavač nije naveden`;
  return [publisher, edition.published_year].filter(Boolean).join(', ');
}

/** A language's name in the site's language ("engleski"); null for an unknown code. */
export function languageName(code: string | null, locale: string): string | null {
  if (!code) return null;
  // not among the names browsers know
  if (code === 'cnr') return $localize`:@@language.cnr:crnogorski`;
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language', fallback: 'none' }).of(code);
    return name ?? null;
  } catch {
    return null;
  }
}
