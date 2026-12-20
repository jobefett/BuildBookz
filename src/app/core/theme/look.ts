import {
  ApplicationRef,
  DOCUMENT,
  Injectable,
  PLATFORM_ID,
  REQUEST,
  computed,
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

/** The covers drifting behind page headers: moving, standing still, or not there. */
export const WALLS = ['moving', 'still', 'off'] as const;
export type Wall = (typeof WALLS)[number];

/** Everything that moves on the site: on or off. */
export const MOTIONS = ['on', 'off'] as const;
export type Motion = (typeof MOTIONS)[number];

export interface LookChoice {
  tone: Tone;
  mode: Mode;
  view: BookView;
  wall: Wall;
  /** null: as the device is set ("reduce motion"). */
  motion: Motion | null;
}

const ONE_YEAR = 60 * 60 * 24 * 365;

/**
 * The choices saved in cookies; without them: Lampa, light or dark as the device, books as
 * covers, a moving wall, animations unless the device asks for less motion.
 */
export function readLook(cookies: string): LookChoice {
  const value = (name: string) =>
    new RegExp(`(?:^|;\\s*)${name}=([a-z]+)`).exec(cookies)?.[1] ?? '';
  const tone = value('bb-tone') as Tone;
  const mode = value('bb-theme') as Mode;
  const view = value('bb-view') as BookView;
  const wall = value('bb-wall') as Wall;
  const motion = value('bb-motion') as Motion;
  return {
    tone: TONES.includes(tone) ? tone : 'lampa',
    mode: mode === 'light' || mode === 'dark' ? mode : 'auto',
    view: BOOK_VIEWS.includes(view) ? view : 'covers',
    wall: WALLS.includes(wall) ? wall : 'moving',
    motion: MOTIONS.includes(motion) ? motion : null,
  };
}

/**
 * How the site looks: the palette, light or dark, whether anything moves, the way books are
 * shown and the wall of covers behind headers. The inline script in index.html puts the first
 * three on `<html>` (data-tone, data-theme, data-motion) before the first paint; this service
 * changes and remembers them, and follows the device while the reader has not chosen. Styles
 * ask for `[data-motion='off']` and code for `moves()`, never for the media query, because the
 * reader's choice comes before the device's. The last two change the page itself, so the server reads them from the request's cookies and
 * the browser takes over the same page.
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

  private readonly calm = this.browser ? this.media('(prefers-reduced-motion: reduce)') : undefined;
  private readonly deviceCalm = signal(!!this.calm?.matches);

  private readonly toneChoice = signal(this.saved.tone);
  private readonly modeChoice = signal(this.saved.mode);
  private readonly viewChoice = signal(this.saved.view);
  private readonly wallChoice = signal(this.saved.wall);
  private readonly motionChoice = signal(this.saved.motion);
  readonly tone = this.toneChoice.asReadonly();
  readonly mode = this.modeChoice.asReadonly();
  readonly view = this.viewChoice.asReadonly();
  readonly wall = this.wallChoice.asReadonly();
  /** False when animations are off: by the reader's choice, otherwise as the device is set. */
  readonly moves = computed(
    () => (this.motionChoice() ?? (this.deviceCalm() ? 'off' : 'on')) === 'on',
  );

  constructor() {
    this.device?.addEventListener('change', () => {
      if (this.mode() === 'auto') this.apply();
    });
    this.calm?.addEventListener('change', () => {
      this.deviceCalm.set(!!this.calm?.matches);
      this.apply();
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

  setWall(wall: Wall): void {
    if (wall === this.wall()) return;
    this.remember('bb-wall', wall === 'moving' ? null : wall);
    this.fade(() => {
      this.wallChoice.set(wall);
      this.app.tick();
    });
  }

  setMotion(motion: Motion): void {
    this.motionChoice.set(motion);
    this.remember('bb-motion', motion);
    this.apply();
  }

  private remember(name: string, value: string | null): void {
    if (!this.browser) return;
    const age = value ? ONE_YEAR : 0;
    this.document.cookie = `${name}=${value ?? ''}; path=/; max-age=${age}; samesite=lax`;
  }

  /** The new look fades in where the browser can do that and animations are on. */
  private fade(change: () => void): void {
    if (!this.browser) return;
    if (!this.moves() || !this.document.startViewTransition) change();
    else this.document.startViewTransition(change);
  }

  private apply(): void {
    const html = this.document.documentElement.dataset;
    const mode = this.mode();
    html['tone'] = this.tone();
    html['motion'] = this.moves() ? 'on' : 'off';
    html['theme'] = mode === 'auto' ? (this.device?.matches ? 'dark' : 'light') : mode;
  }

  private media(query: string): MediaQueryList | undefined {
    return this.document.defaultView?.matchMedia?.(query);
  }
}
