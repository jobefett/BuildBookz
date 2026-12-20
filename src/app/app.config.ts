import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideClientHydration,
  withEventReplay,
  withI18nSupport,
} from '@angular/platform-browser';
import {
  RouteReuseStrategy,
  TitleStrategy,
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
} from '@angular/router';

import { routes } from './app.routes';
import { registerSerbianLatinPlurals } from './core/i18n/locale-data';
import { KeptPages } from './core/layout/kept-pages';
import { SeoTitleStrategy } from './core/seo/seo';

registerSerbianLatinPlurals();

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled' }),
    ),
    // Without i18n support Angular skips hydration of every component that has i18n text
    // (all of ours): they were rendered again in the browser and early input was lost.
    provideClientHydration(withEventReplay(), withI18nSupport()),
    { provide: TitleStrategy, useClass: SeoTitleStrategy },
    { provide: RouteReuseStrategy, useExisting: KeptPages },
  ],
};
