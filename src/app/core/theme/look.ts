import {
  ApplicationRef,
  DOCUMENT,
  Injectable,
  PLATFORM_ID,
  REQUEST,
  inject,
  signal,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

/** The colour palettes; each has a light and a dark version (see styles.css). */
export const TONES = ['lampa', 'papir', 'mahovina'] as const;
export type Tone = (typeof TONES)[number];

/** Light, dark, or whatever the device is set to. */
export const MODES = ['light', 'dark', 'auto'] as const;
export type Mode = (typeof MODES)[number];

/** How lists of books are shown: covers in a grid, one line per book, or spines on a shelf. */
export const BOOK_VIEWS = ['covers', 'list', 'shelf'] as const;
export type BookView = (typeof BOOK_VIEWS)[number];

export interface LookChoice {
  tone: Tone;
  mode: Mode;
  view: BookView;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

/** The choices saved in cookies; without them: Lampa, light or dark as the device, covers. */
export function readLook(cookies: string): LookChoice {
  const value = (name: string) =>
    new RegExp(`(?:^|;\\s*)${name}=([a-z]+)`).exec(cookies)?.[1] ?? '';
  const tone = value('bb-tone') as Tone;
  const mode = value('bb-theme') as Mode;
  const view = value('bb-view') as BookView;
  return {
    tone: TONES.includes(tone) ? tone : 'lampa',
    mode: mode === 'light' || mode === 'dark' ? mode : 'auto',
    view: BOOK_VIEWS.includes(view) ? view : 'covers',
  };
}

/**
 * How the site looks: the palette, light or dark, and the way books are shown. The inline
 * script in index.html applies the saved colours before the first paint; this service changes
 * and remembers them, and follows the device while the reader has not chosen light or dark.
 * The way books are shown changes the page itself, so the server reads it from the request's
 * cookie and the browser takes over the same list.
 */
@Injectable({ providedIn: 'root' })
export class Look {
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly app = inject(ApplicationRef);
  private readonly request = inject(REQUEST, { optional: true });
  private readonly saved = readLook(
    (this.browser ? this.document.cookie : this.request?.headers.get('cookie')) ?? '',
  );
  private readonly device = this.browser ? this.media('(prefers-color-scheme: dark)') : undefined;

  private readonly toneChoice = signal(this.saved.tone);
  private readonly modeChoice = signal(this.saved.mode);
  private readonly viewChoice = signal(this.saved.view);
  readonly tone = this.toneChoice.asReadonly();
  readonly mode = this.modeChoice.asReadonly();
  readonly view = this.viewChoice.asReadonly();

  constructor() {
    this.device?.addEventListener('change', () => {
      if (this.mode() === 'auto') this.apply();
    });
  }

  setTone(tone: Tone): void {
    this.toneChoice.set(tone);
    this.remember('bb-tone', tone);
    this.fade(() => this.apply());
  }

  setMode(mode: Mode): void {
    this.modeChoice.set(mode);
    this.remember('bb-theme', mode === 'auto' ? null : mode);
    this.fade(() => this.apply());
  }

  setView(view: BookView): void {
    if (view === this.view()) return;
    this.remember('bb-view', view);
    this.fade(() => {
      this.viewChoice.set(view);
      this.app.tick();
    });
  }

  private remember(name: string, value: string | null): void {
    if (!this.browser) return;
    const age = value ? ONE_YEAR : 0;
    this.document.cookie = `${name}=${value ?? ''}; path=/; max-age=${age}; samesite=lax`;
  }

  /** The new look fades in where the browser can do that and motion is welcome. */
  private fade(change: () => void): void {
    if (!this.browser) return;
    const still = this.media('(prefers-reduced-motion: reduce)')?.matches;
    if (still || !this.document.startViewTransition) change();
    else this.document.startViewTransition(change);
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
