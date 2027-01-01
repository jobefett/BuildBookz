import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { Router } from '@angular/router';

import { langPath, injectLang } from '../../core/i18n/locale';
import { pathOf } from '../../core/seo/seo';
import { Look } from '../../core/theme/look';

/** A part of a long page: the id of its section and its title. */
export interface Part {
  id: string;
  title: string;
}

/**
 * The parts of a page of text, beside it. The links are real ones (`/privacy#cookies`), so one
 * can be sent or opened in a new tab; a plain click only scrolls, without going through the
 * router, which would take the page back to its top.
 */
@Component({
  selector: 'app-parts-nav',
  template: `
    <nav i18n-aria-label="@@legal.parts" aria-label="Delovi stranice">
      @for (part of parts(); track part.id) {
        <a [href]="path + '#' + part.id" (click)="go($event, part.id)">{{ part.title }}</a>
      }
    </nav>
  `,
  styles: `
    :host {
      position: sticky;
      top: 104px;
      align-self: start;
    }
    nav {
      display: grid;
      gap: 10px;
      font-size: 14.5px;
    }
    a {
      color: var(--bb-muted);
      text-decoration: none;
    }
    a:hover,
    a:focus-visible {
      color: var(--bb-ink);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    @media (max-width: 860px) {
      :host {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PartsNav {
  private readonly document = inject(DOCUMENT);
  private readonly look = inject(Look);
  protected readonly path = langPath(injectLang()) + pathOf(inject(Router).url);

  readonly parts = input.required<readonly Part[]>();

  protected go(event: MouseEvent, id: string): void {
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const section = this.document.getElementById(id);
    if (!section) return;
    event.preventDefault();
    section.scrollIntoView({ behavior: this.look.moves() ? 'smooth' : 'auto' });
    // the keyboard goes on from the part, not from the list
    section.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }
}
