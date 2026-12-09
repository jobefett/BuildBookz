import { registerLocaleData } from '@angular/common';
import localeSr from '@angular/common/locales/sr';
import localeSrLatn from '@angular/common/locales/sr-Latn';

/**
 * Angular's locale data for `sr-Latn` has no plural rules (every number is "other"), so
 * ICU messages would say "4 recenzija". Serbian in Latin script has the same rules as `sr`
 * (one / few / other), so the `sr` plural function is registered for `sr-Latn`.
 */
export function registerSerbianLatinPlurals(): void {
  const data: unknown[] = [...localeSrLatn];
  data[data.length - 1] = localeSr[localeSr.length - 1];
  registerLocaleData(data, 'sr-Latn');
}
