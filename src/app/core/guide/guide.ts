import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  InjectionToken,
  Injector,
  afterRenderEffect,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { CdkTrapFocus } from '@angular/cdk/a11y';
import { Overlay, type OverlayRef } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { NavigationStart, Router, RouterLink } from '@angular/router';
import {
  LucideArrowLeftRight,
  LucideBookOpen,
  LucideCheck,
  LucideDynamicIcon,
  LucideHeart,
  LucidePlus,
  LucideSearch,
  LucideX,
} from '@lucide/angular';
import { filter } from 'rxjs';

import { Auth } from '../auth/auth';
import { type BookCard, Books } from '../books/books';
import { NavMenu } from '../layout/nav-menu';
import { BookCover } from '../../shared/ui/book-cover';
import { GlobeIcon } from '../../shared/ui/globe-icon';
import { MatchRing } from '../../shared/ui/match-ring';
import { Stars } from '../../shared/ui/stars';
import { Toasts } from '../../shared/ui/toast';
import { closeGuide } from './guide-state';

/** The catalogue's books the guide shows on its covers (those with a picture first). */
const BOOKS = 12;
/** Covers on the invitation strip. */
const STRIP = 5;

/**
 * Where the guide was started: the home page invites (a strip first), the settings and the
 * footer open the guide itself.
 */
export type GuideStart = 'home' | 'menu';

interface GuideHandle {
  /** `tip`: point at the settings, where the guide can be started again. */
  close(tip: boolean): void;
}
const GUIDE = new InjectionToken<GuideHandle>('GUIDE');

/**
 * The quick guide ("Brzi vodič"): six short steps along the menu, from what the site is to
 * where everything is, each with a small picture and the place in the menu. The home page
 * offers it with a strip at the bottom that stops nothing. It only shows how the site works:
 * nothing is put on a shelf. Loaded on first use, never part of a page.
 */
@Component({
  selector: 'bb-guide',
  imports: [
    CdkTrapFocus,
    RouterLink,
    LucideArrowLeftRight,
    LucideBookOpen,
    LucideCheck,
    LucideDynamicIcon,
    LucideHeart,
    LucidePlus,
    LucideSearch,
    LucideX,
    BookCover,
    GlobeIcon,
    MatchRing,
    Stars,
  ],
  templateUrl: './guide.html',
  styleUrls: ['./guide.css', './guide-scenes.css', './guide-pictures.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Guide {
  private readonly books = inject(Books);
  private readonly handle = inject(GUIDE);
  protected readonly auth = inject(Auth);
  private readonly menu = inject(NavMenu);

  readonly start = input<GuideStart>('home');

  /** Whether the guide itself is open (on the home page the strip comes first). */
  protected readonly open = linkedSignal(() => this.start() === 'menu');
  protected readonly step = signal(0);

  protected readonly titles = [
    $localize`:@@guide.s1.nav:Šta je BuildBookz`,
    $localize`:@@guide.s2.nav:Dodaj svoje knjige`,
    $localize`:@@guide.s3.nav:Nudiš i želiš`,
    $localize`:@@guide.s4.nav:Nađi knjige i ljude`,
    $localize`:@@guide.s5.nav:Dogovori razmenu`,
    $localize`:@@guide.s6.nav:Gde je šta`,
  ];
  protected readonly last = this.titles.length - 1;
  /** The pages each step speaks of, shown as their place in the menu. */
  protected readonly places: string[][] = [
    [],
    ['/library', '/books'],
    ['/library'],
    ['/trades', '/people', '/similar'],
    ['/trades/mine', '/messages'],
    [],
  ];

  private readonly catalogue = resource({
    loader: () => this.books.catalogue(null, { offset: 0, limit: BOOKS }),
  });
  /** Books with a real cover first: a drawn cover says less about what the picture shows. */
  private readonly rows = computed(() =>
    [...(this.catalogue.value()?.rows ?? [])].sort(
      (a, b) => Number(!a.cover_url) - Number(!b.cover_url),
    ),
  );
  protected readonly strip = computed(() => this.rows().slice(0, STRIP));
  /** The nth book of the pictures; a small catalogue repeats its books. */
  protected book(n: number): BookCard {
    const rows = this.rows();
    return rows[n % rows.length];
  }
  /** The menu as it is, every group and item (a guest's menu lacks some of them). */
  protected readonly groups = this.menu.allGroups;

  /** The guide shows once the catalogue has a book (an empty database has nothing to show). */
  protected readonly ready = computed(() => this.rows().length > 0);

  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  constructor() {
    // nothing to show: close without a trace
    afterRenderEffect(() => {
      if (this.catalogue.status() === 'error' || (this.catalogue.hasValue() && !this.ready())) {
        this.handle.close(false);
      }
    });
    // every step starts at its heading, so a screen reader says what changed
    afterRenderEffect(() => {
      this.step();
      if (this.open()) this.heading()?.nativeElement.focus({ preventScroll: true });
    });
  }

  /** "Moje › Moja biblioteka": where a page is in the menu. */
  protected where(path: string): { group: string; item: string } {
    for (const group of this.groups) {
      const item = group.items.find((entry) => entry.path === path);
      if (item) return { group: group.label, item: item.label };
    }
    return { group: '', item: '' };
  }

  protected stepLabel(): string {
    return $localize`:@@guide.step:Korak ${this.step() + 1}:step: od ${this.titles.length}:count:`;
  }

  protected begin(): void {
    this.step.set(0);
    this.open.set(true);
  }

  protected go(step: number): void {
    this.step.set(Math.max(0, Math.min(this.last, step)));
  }

  /** ×, Escape, "Ne, hvala", "Preskoči" and every way out of the last step: not offered again. */
  protected close(): void {
    closeGuide();
    this.handle.close(!this.open() && this.start() === 'home');
  }
}

/** The note under the settings button after the invitation was closed. */
@Component({
  selector: 'bb-guide-tip',
  template: `<p i18n="@@guide.tip">
    Brzi vodič te čeka ovde, u podešavanjima, i u podnožju strane, kad god zatreba.
  </p>`,
  styles: `
    :host {
      position: relative;
      display: block;
      width: 260px;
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
      .show(
        $localize`:@@guide.tip.menu:Brzi vodič te čeka u meniju, pod „Izgled“, i u podnožju strane.`,
        TIP_MS,
      );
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
