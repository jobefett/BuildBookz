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
/** How long a form waits for a check that shows nothing. */
const PATIENCE = 8000;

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
 * by itself and shows its box only when it wants a click. A form asks for `token()` when it is
 * sent and hands it to Supabase, which checks it.
 */
@Component({
  selector: 'bb-human-check',
  template: `<div #box [class.shown]="shown()"></div>`,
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
  private readonly lang = injectLang();
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  private turnstile: Turnstile | null = null;
  private widget: string | undefined;
  private ready: string | undefined;
  /** The check wants a click, so the reader needs their time. */
  private asking = false;
  protected readonly shown = signal(false);
  private waiting: ((token: string | undefined) => void) | undefined;
  private started: Promise<void> | undefined;

  constructor() {
    afterNextRender(() => (this.started = this.start()));
    inject(DestroyRef).onDestroy(() => {
      this.answer(undefined);
      if (this.widget !== undefined) this.turnstile?.remove(this.widget);
      this.widget = undefined;
    });
  }

  /** A token for one request (Cloudflare takes each only once), or nothing without the check. */
  async token(): Promise<string | undefined> {
    const token = await this.next();
    this.ready = undefined;
    if (this.widget !== undefined) this.turnstile?.reset(this.widget);
    return token;
  }

  private async next(): Promise<string | undefined> {
    const late = new Promise<void>((resolve) => setTimeout(resolve, PATIENCE));
    await Promise.race([this.started, late]);
    if (this.ready || this.widget === undefined) return this.ready;
    return new Promise((resolve) => {
      this.waiting = resolve;
      void late.then(() => {
        if (!this.asking) this.answer(undefined);
      });
    });
  }

  private async start(): Promise<void> {
    this.turnstile = await load(this.document);
    if (!this.turnstile) return;
    this.widget = this.turnstile.render(this.box().nativeElement, {
      sitekey: siteKey(this.document.location.hostname),
      appearance: 'interaction-only',
      size: 'flexible',
      language: this.lang,
      theme: this.document.documentElement.dataset['theme'] === 'dark' ? 'dark' : 'light',
      callback: (token: string) => {
        this.asking = false;
        this.ready = token;
        this.answer(token);
      },
      'expired-callback': () => (this.ready = undefined),
      'before-interactive-callback': () => {
        this.asking = true;
        this.shown.set(true);
      },
      'after-interactive-callback': () => (this.asking = false),
      'error-callback': () => this.answer(undefined),
      'unsupported-callback': () => this.answer(undefined),
    });
  }

  private answer(token: string | undefined): void {
    this.waiting?.(token);
    this.waiting = undefined;
  }
}
