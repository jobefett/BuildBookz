import type { Condition } from './conditions';

// apart from conditions.ts, which the services need on every page: only lazy pages show these
const LABELS: Record<Condition, string> = {
  like_new: $localize`:@@condition.like_new:Kao nova`,
  used: $localize`:@@condition.used:Čitana`,
  damaged: $localize`:@@condition.damaged:Oštećena`,
};

const HINTS: Record<Condition, string> = {
  like_new: $localize`:@@condition.like_new.hint:Bez tragova čitanja. Korice i hrbat su čitavi.`,
  used: $localize`:@@condition.used.hint:Vidi se da je čitana, ali ništa ne nedostaje.`,
  damaged: $localize`:@@condition.damaged.hint:Savijene ili pocepane korice, beleške ili mrlje. Može da se čita.`,
};

export function conditionLabel(condition: Condition): string {
  return LABELS[condition];
}

export function conditionHint(condition: Condition): string {
  return HINTS[condition];
}
