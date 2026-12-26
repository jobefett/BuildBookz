import { ChangeDetectionStrategy, Component, Injector, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import {
  LucideBookOpen,
  LucideDynamicIcon,
  type LucideIcon,
  LucideLayoutGrid,
  LucideLibrary,
  LucideList,
  LucideMonitor,
  LucideMoon,
  LucideSun,
} from '@lucide/angular';
import { filter, map } from 'rxjs';

import { Dropdown } from '../../shared/ui/dropdown';
import { injectLang, langPath, rememberLang } from '../i18n/locale';
import { type BookView, Look, type Mode, type Motion, type Tone, type Wall } from '../theme/look';

/**
 * The settings behind the gear: palette, light or dark, the way books are shown, animations, the
 * covers behind headers, language, and the quick guide again.
 * Every choice applies at once.
 */
@Component({
  selector: 'bb-look-panel',
  imports: [LucideBookOpen, LucideDynamicIcon],
  template: `
    <fieldset>
      <legend i18n="@@look.tone">Boje</legend>
      <div class="tones">
        @for (tone of tones; track tone.id) {
          <label>
            <input
              class="sr-only"
              type="radio"
              name="bb-tone"
              [value]="tone.id"
              [checked]="look.tone() === tone.id"
              (change)="look.setTone(tone.id)"
            />
            <span class="card">
              <span class="swatch" aria-hidden="true">
                <span [attr.data-tone]="tone.id" data-theme="light"><i></i><i></i></span>
                <span [attr.data-tone]="tone.id" data-theme="dark"><i></i><i></i></span>
              </span>
              <b>{{ tone.label }}</b>
            </span>
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend i18n="@@look.mode">Tema</legend>
      <div class="bb-seg">
        @for (mode of modes; track mode.id) {
          <label class="flex-auto">
            <input
              class="sr-only"
              type="radio"
              name="bb-theme"
              [value]="mode.id"
              [checked]="look.mode() === mode.id"
              (change)="look.setMode(mode.id)"
            />
            <span class="bb-seg-item"
              ><svg [lucideIcon]="mode.icon" class="size-4" aria-hidden="true"></svg
              >{{ mode.label }}</span
            >
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend i18n="@@look.view">Prikaz knjiga</legend>
      <div class="bb-seg">
        @for (view of views; track view.id) {
          <label class="flex-auto">
            <input
              class="sr-only"
              type="radio"
              name="bb-view"
              [value]="view.id"
              [checked]="look.view() === view.id"
              (change)="look.setView(view.id)"
            />
            <span class="bb-seg-item"
              ><svg [lucideIcon]="view.icon" class="size-4" aria-hidden="true"></svg
              >{{ view.label }}</span
            >
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend i18n="@@look.motion">Animacije</legend>
      <div class="bb-seg">
        @for (motion of motions; track motion.id) {
          <label class="flex-auto">
            <input
              class="sr-only"
              type="radio"
              name="bb-motion"
              [value]="motion.id"
              [checked]="look.moves() === (motion.id === 'on')"
              (change)="look.setMotion(motion.id)"
            />
            <span class="bb-seg-item">{{ motion.label }}</span>
          </label>
        }
      </div>
    </fieldset>
    <fieldset>
      <legend i18n="@@look.wall">Korice u pozadini</legend>
      <div class="bb-seg">
        @for (wall of walls; track wall.id) {
          <label class="flex-auto">
            <input
              class="sr-only"
              type="radio"
              name="bb-wall"
              [value]="wall.id"
              [checked]="look.wall() === wall.id"
              (change)="look.setWall(wall.id)"
            />
            <span class="bb-seg-item">{{ wall.label }}</span>
          </label>
        }
      </div>
      @if (look.wall() === 'moving' && !look.moves()) {
        <p class="hint" i18n="@@look.wall.calm">Miruju dok su animacije isključene.</p>
      }
    </fieldset>
    <div class="group" role="group" aria-labelledby="look-lang">
      <p id="look-lang" i18n="@@look.lang">Jezik</p>
      <div class="bb-seg">
        @for (lang of langs(); track lang.code) {
          <a
            class="bb-seg-item"
            [href]="lang.href"
            [attr.hreflang]="lang.code"
            [attr.lang]="lang.code"
            [attr.aria-current]="lang.current || null"
            (click)="rememberLang(lang.code)"
            >{{ lang.label }}</a
          >
        }
      </div>
    </div>
    <button type="button" class="guide" (click)="startGuide()">
      <span class="ico"><svg lucideBookOpen class="size-[18px]" aria-hidden="true"></svg></span>
      <span class="grid text-left">
        <b i18n="@@guide.start">Brzi vodič</b>
        <small i18n="@@guide.start.text">Kako se koristi BuildBookz, u 6 koraka</small>
      </span>
    </button>
  `,
  styleUrl: './look-panel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LookPanel {
  protected readonly look = inject(Look);
  private readonly injector = inject(Injector);
  /** The gear's dropdown, closed when the guide starts. */
  private readonly dropdown = inject(Dropdown, { optional: true });
  private readonly router = inject(Router);
  private readonly lang = injectLang();

  protected readonly tones: { id: Tone; label: string }[] = [
    { id: 'lampa', label: $localize`:@@look.tone.lampa:Lampa` },
    { id: 'papir', label: $localize`:@@look.tone.papir:Papir` },
    { id: 'mahovina', label: $localize`:@@look.tone.mahovina:Mahovina` },
  ];
  protected readonly modes: { id: Mode; label: string; icon: LucideIcon }[] = [
    { id: 'light', label: $localize`:@@look.mode.light:Svetla`, icon: LucideSun },
    { id: 'dark', label: $localize`:@@look.mode.dark:Tamna`, icon: LucideMoon },
    { id: 'auto', label: $localize`:@@look.mode.auto:Kao uređaj`, icon: LucideMonitor },
  ];

  protected readonly views: { id: BookView; label: string; icon: LucideIcon }[] = [
    { id: 'covers', label: $localize`:@@view.covers:Korice`, icon: LucideLayoutGrid },
    { id: 'list', label: $localize`:@@view.list:Lista`, icon: LucideList },
    { id: 'shelf', label: $localize`:@@view.shelf:Polica`, icon: LucideLibrary },
  ];

  protected readonly motions: { id: Motion; label: string }[] = [
    { id: 'on', label: $localize`:@@look.motion.on:Uključene` },
    { id: 'off', label: $localize`:@@look.motion.off:Isključene` },
  ];

  protected readonly walls: { id: Wall; label: string }[] = [
    { id: 'moving', label: $localize`:@@look.wall.moving:Pokretne` },
    { id: 'still', label: $localize`:@@look.wall.still:Mirne` },
    { id: 'off', label: $localize`:@@look.wall.off:Bez njih` },
  ];

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly rememberLang = rememberLang;

  protected async startGuide(): Promise<void> {
    this.dropdown?.close(true);
    const { openGuide } = await import('../guide/guide');
    openGuide(this.injector, 'menu');
  }

  /** The same page in each language (a full page load: each language is its own build). */
  protected readonly langs = computed(() =>
    (
      [
        { code: 'en', label: 'English' },
        { code: 'sr', label: 'Srpski' },
      ] as const
    ).map((lang) => ({
      ...lang,
      href: langPath(lang.code) + this.url(),
      current: lang.code === this.lang,
    })),
  );
}
