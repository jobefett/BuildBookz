import { DOCUMENT, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** The colour palettes; each has a light and a dark version (see styles.css). */
export const TONES = ['lampa', 'papir', 'mahovina'] as const;
export type Tone = (typeof TONES)[number];

/** Light, dark, or whatever the device is set to. */
export const MODES = ['light', 'dark', 'auto'] as const;
export type Mode = (typeof MODES)[number];

export interface LookChoice {
  tone: Tone;
  mode: Mode;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

/** The choices saved in cookies; without one the palette is Lampa and the device decides. */
export function readLook(cookies: string): LookChoice {
  const value = (name: string) =>
    new RegExp(`(?:^|;\\s*)${name}=([a-z]+)`).exec(cookies)?.[1] ?? '';
  const tone = value('bb-tone') as Tone;
  const mode = value('bb-theme') as Mode;
  return {
    tone: TONES.includes(tone) ? tone : 'lampa',
    mode: mode === 'light' || mode === 'dark' ? mode : 'auto',
  };
}

/**
 * How the site looks: the palette and light or dark. The inline script in index.html applies
 * the saved choice before the first paint; this service changes and remembers it, and follows
 * the device while the reader has not chosen light or dark.
 */
@Injectable({ providedIn: 'root' })
export class Look {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly saved = readLook(this.browser ? this.document.cookie : '');
  private readonly device = this.browser ? this.media('(prefers-color-scheme: dark)') : undefined;

  private readonly toneChoice = signal(this.saved.tone);
  private readonly modeChoice = signal(this.saved.mode);
  readonly tone = this.toneChoice.asReadonly();
  readonly mode = this.modeChoice.asReadonly();

  constructor() {
    this.device?.addEventListener('change', () => {
      if (this.mode() === 'auto') this.apply();
    });
  }

  setTone(tone: Tone): void {
    this.toneChoice.set(tone);
    this.remember('bb-tone', tone);
    this.fade();
  }

  setMode(mode: Mode): void {
    this.modeChoice.set(mode);
    this.remember('bb-theme', mode === 'auto' ? null : mode);
    this.fade();
  }

  private remember(name: string, value: string | null): void {
    if (!this.browser) return;
    const age = value ? ONE_YEAR : 0;
    this.document.cookie = `${name}=${value ?? ''}; path=/; max-age=${age}; samesite=lax`;
  }

  /** The new colours fade in where the browser can do that and motion is welcome. */
  private fade(): void {
    if (!this.browser) return;
    const still = this.media('(prefers-reduced-motion: reduce)')?.matches;
    if (still || !this.document.startViewTransition) this.apply();
    else this.document.startViewTransition(() => this.apply());
  }

  private apply(): void {
    const html = this.document.documentElement.dataset;
    const mode = this.mode();
    html['tone'] = this.tone();
    html['theme'] = mode === 'auto' ? (this.device?.matches ? 'dark' : 'light') : mode;
  }

  private media(query: string): MediaQueryList | undefined {
    return this.document.defaultView?.matchMedia?.(query);
  }
}
