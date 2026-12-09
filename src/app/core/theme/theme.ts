import { DOCUMENT, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export type Theme = 'light' | 'dark';

const COOKIE = 'bb-theme';
const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * Light / dark theme. The first paint is decided by the inline script in index.html
 * (cookie, otherwise the system preference); this service only toggles and remembers it.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly theme = signal<Theme>(this.read());

  toggle(): void {
    this.set(this.theme() === 'dark' ? 'light' : 'dark');
  }

  set(theme: Theme): void {
    this.theme.set(theme);
    if (!this.browser) return;
    this.document.documentElement.dataset['theme'] = theme;
    this.document.cookie = `${COOKIE}=${theme}; path=/; max-age=${ONE_YEAR}; samesite=lax`;
  }

  private read(): Theme {
    if (!this.browser) return 'light';
    return this.document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light';
  }
}
