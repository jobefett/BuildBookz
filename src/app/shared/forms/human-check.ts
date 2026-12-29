import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';

import { injectLang } from '../../core/i18n/locale';

/** The part of Cloudflare's script this component uses. */
interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string;
  reset(widget: string): void;
  remove(widget: string): void;
}

/** Cloudflare asks for this exact address: a copy would stop working with their next change. */
const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** Public, like every sitekey; the widget knows only our own address. */
const OWN_KEY = '0x4AAAAAAHBvZmWpI38ubObG';
/** Cloudflare's own key for tests: passes everywhere and shows nothing. */
const TEST_KEY = '1x00000000000000000000BB';
/** How long a form waits while the check works by itself; a click it asks for has no limit. */
const PATIENCE = 30_000;
/** An answer that takes longer than this is explained on the page. */
const AT_ONCE = 1000;
/** After an error the check tries again by itself, this much later. */
const RETRY = 2000;
/** Errors that stay, from Cloudflare's list: the sitekey, the address, the clock of the device. */
const LASTING = /^(1101|1102|2001|4000)/;

export function siteKey(host: string): string {
  return /^(www\.)?buildbookz\.com$/.test(host) ? OWN_KEY : TEST_KEY;
}

let script: Promise<Turnstile | null> | undefined;

/** Null when the script does not come (a blocker, no network): the server then decides. */
function load(document: Document): Promise<Turnstile | null> {
  return (script ??= new Promise((resolve) => {
    const view = document.defaultView as (Window & { turnstile?: Turnstile }) | null;
    const element = document.createElement('script');
    element.src = SCRIPT;
    element.onload = () => resolve(view?.turnstile ?? null);
    element.onerror = () => {
      script = undefined;
      element.remove();
      resolve(null);
    };
    document.head.append(element);
  }));
}

/**
 * Cloudflare Turnstile: keeps bots off the forms that sign in, sign up and send emails. It works
 * by itself and shows its box only when it wants a click. A form hands `token()` to `Account`,
 * which asks for it when the request is about to leave, and Supabase checks it. The form waits as
 * long as the check works, and the page says so: a request without a token is refused.
 */
@Component({
  selector: 'bb-human-check',
  template: `
    <div #box [class.shown]="shown()"></div>
    <div role="status">
      @switch (note()) {
        @case ('working') {
          <p class="bb-notice" i18n="@@human.working">
            Proveravamo da nisi robot. Ovo ponekad potraje nekoliko sekundi.
          </p>
        }
        @case ('click') {
          <p class="bb-notice" i18n="@@human.click">Potvrdi iznad da nisi robot, pa nastavljamo.</p>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    /* takes no place until there is something to click */
    .shown {
      margin-top: 18px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HumanCheck {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lang = injectLang();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  private turnstile: Turnstile | null = null;
  private widget: string | undefined;
  private ready: string | undefined;
  /** The check wants a click, so the reader needs their time. */
  private asking = false;
  /** No use waiting: the check cannot work here. */
  private hopeless = false;
  /** A form that waits for the answer, and until when. */
  private waiting: (() => void) | undefined;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private explain: ReturnType<typeof setTimeout> | undefined;
  protected readonly shown = signal(false);
  protected readonly note = signal<'working' | 'click' | null>(null);

  constructor() {
    afterNextRender(() => void this.start());
    this.destroyRef.onDestroy(() => {
      this.giveUp();
      if (this.widget !== undefined) this.turnstile?.remove(this.widget);
      this.widget = undefined;
    });
  }

  /**
   * A token for one request (Cloudflare takes each only once), or nothing without the check. A
   * check that has not answered goes on, so that the next try finds it further.
   */
  async token(): Promise<string | undefined> {
    if (!this.ready && !this.hopeless) await this.answer();
    const token = this.ready;
    this.ready = undefined;
    if (token && this.widget !== undefined) this.turnstile?.reset(this.widget);
    return token;
  }

  private answer(): Promise<void> {
    return new Promise((resolve) => {
      this.waiting = resolve;
      if (this.asking) this.note.set('click');
      else this.countDown();
      // the script may have met a bad connection when the page opened
      void this.start();
    });
  }

  private async start(): Promise<void> {
    if (this.widget !== undefined) return;
    this.turnstile = await load(this.document);
    if (this.widget !== undefined || this.destroyRef.destroyed) return;
    if (!this.turnstile) return this.goOn();
    this.widget = this.turnstile.render(this.box().nativeElement, {
      sitekey: siteKey(this.document.location.hostname),
      appearance: 'interaction-only',
      size: 'flexible',
      language: this.lang,
      theme: this.document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light',
      'retry-interval': RETRY,
      callback: (token: string) => {
        this.asking = false;
        this.ready = token;
        this.goOn();
      },
      'expired-callback': () => (this.ready = undefined),
      'before-interactive-callback': () => {
        this.asking = true;
        this.shown.set(true);
        if (!this.waiting) return;
        this.stopCount();
        this.note.set('click');
      },
      'after-interactive-callback': () => this.worksAgain(),
      'error-callback': (code: unknown) => {
        if (LASTING.test(String(code))) this.giveUp();
        else this.worksAgain();
        return true; // told on the page, not in the console
      },
      'unsupported-callback': () => this.giveUp(),
    });
  }

  private worksAgain(): void {
    this.asking = false;
    if (this.waiting) this.countDown();
  }

  /** One limit for all the tries of the check, however many errors it meets. */
  private countDown(): void {
    if (this.limit !== undefined) return;
    this.note.set(null);
    this.explain = setTimeout(() => this.note.set('working'), AT_ONCE);
    this.limit = setTimeout(() => this.goOn(), PATIENCE);
  }

  private stopCount(): void {
    clearTimeout(this.explain);
    clearTimeout(this.limit);
    this.limit = undefined;
  }

  private giveUp(): void {
    this.hopeless = true;
    this.goOn();
  }

  /** The form goes on, with a token or without it. */
  private goOn(): void {
    this.stopCount();
    this.note.set(null);
    this.waiting?.();
    this.waiting = undefined;
  }
}
