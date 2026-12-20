import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  InjectionToken,
  Injector,
  afterRenderEffect,
  computed,
  inject,
  input,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Overlay, type OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import { LucideArrowLeftRight, LucideHeart, LucideX } from '@lucide/angular';
import { filter } from 'rxjs';

import { Auth } from '../auth/auth';
import { type BookCard, Books } from '../books/books';
import { Shelf } from '../books/shelf';
import { BookCover } from '../../shared/ui/book-cover';
import { spineLook } from '../../shared/ui/book-colors';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { Toasts } from '../../shared/ui/toast';
import { closeGuide, forgetPick, rememberPick } from './guide-state';

/** The catalogue's books the guide shows: covers to choose from, Ana's shelf, the spines. */
const BOOKS = 24;
const CHOICES = 5;
const ANAS = 4;
const SPINES = 22;

/** Where the guide was started: the home page invites new visitors, the settings start it again. */
export type GuideStart = 'home' | 'settings';

interface GuideHandle {
  /** `tip`: point at the settings, where the guide can be started again. */
  close(tip: boolean): void;
}
const GUIDE = new InjectionToken<GuideHandle>('GUIDE');

interface Spine {
  id: string;
  mine: boolean;
  c1: string;
  band: string;
  width: number;
  height: number;
}

/**
 * The mini guide, about 20 seconds: which of these books the reader has at home (a strip at the
 * bottom of the page that does not stop anything), then three scenes in a dialog: the book is on
 * their shelf and in the catalogue of all shelves (and how a book that is not here yet is
 * added), a reader nearby wants it, and the swap. Loaded on first use, never part of a page.
 */
@Component({
  selector: 'bb-guide',
  imports: [
    CdkTrapFocus,
    RouterLink,
    LucideArrowLeftRight,
    LucideHeart,
    LucideX,
    BookCover,
    GlobeIcon,
  ],
  templateUrl: './guide.html',
  styleUrls: ['./guide.css', './guide-scenes.css', './guide-swap.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Guide {
  private readonly books = inject(Books);
  private readonly shelf = inject(Shelf);
  private readonly handle = inject(GUIDE);
  protected readonly auth = inject(Auth);

  readonly start = input<GuideStart>('home');

  /** 0 is the invitation, 1–3 the dialog. */
  protected readonly scene = signal(0);
  /** The book the reader has at home, or the example when they have none of them. */
  protected readonly picked = signal<BookCard | null>(null);
  /** "Nijednu, ali pokaži mi": the book is only an example. */
  protected readonly pretend = signal(false);
  /** The book taken from Ana's shelf. */
  protected readonly taken = signal<BookCard | null>(null);

  private readonly catalogue = resource({
    loader: async () => {
      const { rows } = await this.books.catalogue(null, { offset: 0, limit: BOOKS });
      // a reader who already keeps a book is not asked whether they have it
      const kept = this.auth.signedIn()
        ? await this.shelf.statusAmong(rows.map(({ id }) => id))
        : new Map<string, unknown>();
      return { rows, kept };
    },
  });
  private readonly rows = computed(() => this.catalogue.value()?.rows ?? []);
  /** Books with a real cover first: a drawn cover says less about which book it is. */
  private readonly withCovers = computed(() =>
    [...this.rows()].sort((a, b) => Number(!a.cover_url) - Number(!b.cover_url)),
  );

  protected readonly choices = computed(() => {
    const kept = this.catalogue.value()?.kept;
    return this.withCovers()
      .filter(({ id }) => !kept?.has(id))
      .slice(0, CHOICES);
  });
  protected readonly anas = computed(() => {
    const skip = new Set([...this.choices(), this.picked()].map((book) => book?.id));
    return this.withCovers()
      .filter(({ id }) => !skip.has(id))
      .slice(0, ANAS);
  });
  /** The catalogue as spines, the reader's book in the middle. */
  protected readonly spines = computed<Spine[]>(() => {
    const picked = this.picked();
    if (!picked) return [];
    const others = this.rows()
      .filter(({ id }) => id !== picked.id)
      .slice(0, SPINES - 1);
    const middle = Math.min(Math.floor(SPINES / 2), others.length);
    return [...others.slice(0, middle), picked, ...others.slice(middle)].map((book) => {
      const { c1, band, width, height } = spineLook(book);
      return { id: book.id, mine: book === picked, c1, band, width, height };
    });
  });

  /** The guide shows only with enough books (an empty database has nothing to show). */
  protected readonly ready = computed(() => this.choices().length >= 3 && this.anas().length >= 3);
  protected readonly steps = [0, 1, 2, 3];

  private readonly arc = viewChild<ElementRef<SVGPathElement>>('arc');
  private readonly sheet = viewChild<ElementRef<HTMLElement>>('sheet');
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // nothing to show: close without a trace
    afterRenderEffect(() => {
      if (this.catalogue.status() === 'error' || (this.catalogue.hasValue() && !this.ready())) {
        this.handle.close(false);
      }
    });
    // every scene of the dialog starts at its heading, so a screen reader says what changed
    afterRenderEffect(() => {
      if (this.scene() > 0) this.heading()?.nativeElement.focus({ preventScroll: true });
    });
    // the dotted line from the reader's book to the same book in the catalogue
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => draw());
    const draw = () => {
      const path = this.arc()?.nativeElement;
      if (path) path.setAttribute('d', arcPath(host));
    };
    afterRenderEffect(() => {
      const sheet = this.sheet()?.nativeElement;
      observer?.disconnect();
      if (this.scene() !== 1 || !sheet) return;
      draw();
      observer?.observe(sheet);
    });
    inject(DestroyRef).onDestroy(() => observer?.disconnect());
  }

  protected haveLabel(book: BookCard): string {
    return $localize`:@@guide.have:Imam „${book.title}:title:“`;
  }

  protected takeLabel(book: BookCard): string {
    return $localize`:@@guide.take:Biram „${book.title}:title:“`;
  }

  protected stepLabel(): string {
    return $localize`:@@guide.step:Korak ${this.scene() + 1}:step: od 4`;
  }

  /** The reader has this book at home: on their shelf now, or once a guest has an account. */
  protected pick(book: BookCard): void {
    this.picked.set(book);
    this.pretend.set(false);
    if (this.auth.signedIn()) void this.shelf.add(book.id, 'owned');
    else rememberPick({ id: book.id, title: book.title });
    this.scene.set(1);
  }

  /** None of them: the most kept book serves as the example, and nothing is put anywhere. */
  protected none(): void {
    const example = this.choices()[0];
    if (!example) return;
    forgetPick();
    this.picked.set(example);
    this.pretend.set(true);
    this.scene.set(1);
  }

  protected next(): void {
    this.scene.update((scene) => scene + 1);
  }

  protected take(book: BookCard): void {
    this.taken.set(book);
    this.scene.set(3);
  }

  /** ×, Escape, "Preskoči" and every way out of the last scene: the guide is not offered again. */
  protected close(): void {
    closeGuide();
    this.handle.close(this.scene() === 0 && this.start() === 'home');
  }
}

/**
 * From the top of the reader's book to the top of its spine in the catalogue: over both when
 * they stand side by side, around the right when the catalogue is under the shelf (phones).
 */
function arcPath(host: HTMLElement): string {
  const svg = host.querySelector('.arc')?.getBoundingClientRect();
  const a = host.querySelector('.me')?.getBoundingClientRect();
  const b = host.querySelector('.sp.mine')?.getBoundingClientRect();
  if (!svg || !a || !b) return '';
  const x1 = a.left + a.width / 2 - svg.left;
  const y1 = a.top - svg.top - 10;
  const x2 = b.left + b.width / 2 - svg.left;
  const y2 = b.top - svg.top - 14;
  if (b.top > a.bottom) {
    const right = a.right - svg.left + 12;
    const mid = a.top - svg.top + 40;
    return `M${right} ${mid} C ${svg.width - 10} ${mid - 10}, ${x2 + 60} ${y2 - 90}, ${x2} ${y2}`;
  }
  const top = Math.min(y1, y2) - 58;
  return `M${x1} ${y1} C ${x1 + 60} ${top}, ${x2 - 60} ${top}, ${x2} ${y2}`;
}

/** The note under the settings button after the invitation was closed. */
@Component({
  selector: 'bb-guide-tip',
  template: `<p i18n="@@guide.tip">Uputstvo te čeka ovde, u podešavanjima, kad god zatreba.</p>`,
  styles: `
    :host {
      position: relative;
      display: block;
      width: 250px;
      padding: 14px 16px;
      border-radius: var(--bb-radius);
      background: var(--bb-ink);
      color: var(--bb-bg);
      font-size: 14.5px;
      line-height: 1.45;
      box-shadow: var(--bb-shadow-panel);
      animation: bb-pop 0.2s var(--bb-ease);
    }
    /* the point, under the gear */
    :host::before {
      content: '';
      position: absolute;
      top: -6px;
      right: 14px;
      width: 14px;
      height: 14px;
      rotate: 45deg;
      border-radius: 2px;
      background: inherit;
    }
    :host-context([data-motion='off']) {
      animation: none;
    }
  `,
  host: { role: 'status' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GuideTip {}

const TIP_MS = 6000;
let open: OverlayRef | null = null;

/** Starts the guide, unless it is already on screen. */
export function openGuide(injector: Injector, start: GuideStart): void {
  if (open) return;
  const overlay = injector.get(Overlay);
  const router = injector.get(Router);
  const ref = overlay.create({
    positionStrategy: overlay.position().global(),
    scrollStrategy: overlay.scrollStrategies.noop(),
  });
  open = ref;
  const leaving = router.events
    .pipe(filter((event) => event instanceof NavigationStart))
    .subscribe(() => close(false));
  const close = (tip: boolean) => {
    if (open !== ref) return;
    ref.dispose();
    if (tip) showTip(injector);
  };
  const portal = new ComponentPortal(
    Guide,
    null,
    Injector.create({ providers: [{ provide: GUIDE, useValue: { close } }], parent: injector }),
  );
  const guide = ref.attach(portal);
  guide.setInput('start', start);
  // however it goes (closed, or the whole app torn down), another guide may start
  guide.onDestroy(() => {
    if (open === ref) open = null;
    leaving.unsubscribe();
  });
}

function showTip(injector: Injector): void {
  const document = injector.get(DOCUMENT);
  const gear = document.getElementById('bb-settings');
  // the narrowest phones have no room for the gear: the same words as a toast
  if (!gear?.offsetParent) {
    injector
      .get(Toasts)
      .show($localize`:@@guide.tip.menu:Uputstvo te čeka u meniju, pod „Izgled“.`, TIP_MS);
    return;
  }
  const overlay = injector.get(Overlay);
  const ref = overlay.create({
    positionStrategy: overlay
      .position()
      .flexibleConnectedTo(gear)
      .withPositions([
        { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 12 },
      ]),
  });
  ref.attach(new ComponentPortal(GuideTip));
  const done = () => {
    document.removeEventListener('pointerdown', done, true);
    document.removeEventListener('keydown', done, true);
    clearTimeout(timer);
    ref.dispose();
  };
  const timer = setTimeout(done, TIP_MS);
  document.addEventListener('pointerdown', done, true);
  document.addEventListener('keydown', done, true);
}
