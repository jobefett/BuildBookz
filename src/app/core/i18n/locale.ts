import { LOCALE_ID, inject } from '@angular/core';

export type AppLang = 'sr' | 'en';

export const APP_LANGS: readonly AppLang[] = ['sr', 'en'];

/** The URL language segment of the running build ('sr-Latn' → 'sr'). */
export function langFromLocale(localeId: string): AppLang {
  return localeId.toLowerCase().startsWith('en') ? 'en' : 'sr';
}

/** Must be called in an injection context. */
export function injectLang(): AppLang {
  return langFromLocale(inject(LOCALE_ID));
}
