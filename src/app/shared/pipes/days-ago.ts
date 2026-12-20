import { LOCALE_ID, Pipe, type PipeTransform, inject } from '@angular/core';
import { formatDate } from '@angular/common';

const DAY_MS = 86_400_000;
/** From here on the date itself says more than "12 days ago". */
const RECENT_DAYS = 7;

/** "danas", "juče", "pre 3 dana", and after a week the date. */
@Pipe({ name: 'bbDaysAgo' })
export class DaysAgo implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);

  transform(value: string, now = new Date()): string {
    return daysAgo(value, this.locale, now);
  }
}

export function daysAgo(value: string, locale: string, now: Date): string {
  const date = new Date(value);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  // a clock a little ahead of ours is still today
  if (days > RECENT_DAYS) return formatDate(date, 'mediumDate', locale);
  return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-Math.max(days, 0), 'day');
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}
