import {
  ApplicationConfig,
  CSP_NONCE,
  REQUEST_CONTEXT,
  inject,
  mergeApplicationConfig,
} from '@angular/core';
import { provideServerRendering, withRoutes } from '@angular/ssr';
import { appConfig } from './app.config';
import { serverRoutes } from './app.routes.server';
import { isAppRequestContext } from './core/supabase/request-context';

const serverConfig: ApplicationConfig = {
  providers: [
    provideServerRendering(withRoutes(serverRoutes)),
    // The nonce of this response's Content-Security-Policy header (src/server.ts).
    {
      provide: CSP_NONCE,
      useFactory: () => {
        const context = inject(REQUEST_CONTEXT, { optional: true });
        return isAppRequestContext(context) ? (context.nonce ?? null) : null;
      },
    },
  ],
};

export const config = mergeApplicationConfig(appConfig, serverConfig);
