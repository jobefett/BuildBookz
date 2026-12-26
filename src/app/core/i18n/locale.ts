import { LOCALE_ID, inject } from '@angular/core';

export type AppLang = 'sr' | 'en';

/** In the order the site lists them. */
export const APP_LANGS: readonly AppLang[] = ['en', 'sr'];

/** The language of the addresses without a prefix, and what search engines offer to everybody. */
export const DEFAULT_LANG: AppLang = 'en';

/** What the addresses of a language start with: "" for the default one, "/sr" (`subPath` in angular.json). */
export function langPath(lang: AppLang): string {
  return lang === DEFAULT_LANG ? '' : `/${lang}`;
}

/** The cookie with the language the reader picked in the menu; the server reads it for "/". */
export const LANG_COOKIE = 'bb-lang';

/** For a click in the browser; kept for a year. */
export function rememberLang(lang: AppLang): void {
  document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=31536000; samesite=lax`;
}

/** The URL language segment of the running build ('sr-Latn' → 'sr'). */
export function langFromLocale(localeId: string): AppLang {
  return localeId.toLowerCase().startsWith('en') ? 'en' : 'sr';
}

/** Must be called in an injection context. */
export function injectLang(): AppLang {
  return langFromLocale(inject(LOCALE_ID));
}
