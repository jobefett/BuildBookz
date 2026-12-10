import { type GenreId, isGenreId } from './genre-ids';

/** Translated genre names (the ids are stored in books.genres). */
const LABELS: Record<GenreId, () => string> = {
  fiction: () => $localize`:@@genre.fiction:Roman`,
  classics: () => $localize`:@@genre.classics:Klasici`,
  science_fiction: () => $localize`:@@genre.scienceFiction:Naučna fantastika`,
  fantasy: () => $localize`:@@genre.fantasy:Fantastika`,
  crime: () => $localize`:@@genre.crime:Krimi i triler`,
  horror: () => $localize`:@@genre.horror:Horor`,
  romance: () => $localize`:@@genre.romance:Ljubavni`,
  adventure: () => $localize`:@@genre.adventure:Avantura`,
  historical_fiction: () => $localize`:@@genre.historicalFiction:Istorijski roman`,
  drama: () => $localize`:@@genre.drama:Drama`,
  poetry: () => $localize`:@@genre.poetry:Poezija`,
  humor: () => $localize`:@@genre.humor:Humor`,
  children: () => $localize`:@@genre.children:Za decu`,
  young_adult: () => $localize`:@@genre.youngAdult:Za mlade`,
  non_fiction: () => $localize`:@@genre.nonFiction:Publicistika`,
  history: () => $localize`:@@genre.history:Istorija`,
  biography: () => $localize`:@@genre.biography:Biografije`,
  philosophy: () => $localize`:@@genre.philosophy:Filozofija`,
  science: () => $localize`:@@genre.science:Nauka`,
  psychology: () => $localize`:@@genre.psychology:Psihologija`,
  self_help: () => $localize`:@@genre.selfHelp:Samopomoć`,
};

/** The genre's name in the current language; unknown ids are shown as they are. */
export function genreLabel(id: string): string {
  return isGenreId(id) ? LABELS[id]() : id;
}
