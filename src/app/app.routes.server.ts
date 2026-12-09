import { RenderMode, type ServerRoute } from '@angular/ssr';

/** Every page depends on the signed-in reader, so pages are rendered per request. */
export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
  },
];
