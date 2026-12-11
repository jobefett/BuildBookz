import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideClientHydration,
  withEventReplay,
  withI18nSupport,
} from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';

import { routes } from './app.routes';
import { registerSerbianLatinPlurals } from './core/i18n/locale-data';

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
  ],
};
