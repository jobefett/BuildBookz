import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';

import { Books } from '../../core/books/books';
import { pagedResource } from '../../core/data/paged';
import { Look } from '../../core/theme/look';
import { CoverWall } from '../../shared/ui/cover-wall';
import { Logo } from '../../shared/ui/logo';

/** Covers on the wall. */
const COVERS = 24;

/**
 * The pages outside the site's frame (sign-in, registration, choosing a username): one panel
 * with the ribbon, in front of the wall of the catalogue's covers.
 */
@Component({
  selector: 'app-doorway',
  imports: [CoverWall, Logo],
  template: `
    @if (look.wall() !== 'off' && wall().length) {
      <bb-cover-wall class="deep" [books]="wall()" [rows]="4" />
    }
    <main class="sheet bb-panel">
      <bb-logo />
      <ng-content />
    </main>
  `,
  styles: `
    :host {
      position: relative;
      isolation: isolate;
      display: grid;
      place-items: center;
      min-height: 100vh;
      min-height: 100dvh;
      padding: 32px 16px;
    }
    bb-cover-wall {
      position: fixed;
      inset: 0;
      z-index: -1;
      opacity: calc(var(--bb-wall-strength) * 0.85);
    }
    /* the ribbon hangs over the panel's top edge, the wordmark inside the panel */
    .sheet {
      position: relative;
      width: min(460px, 100%);
      padding: 124px 44px 36px;
      box-shadow: var(--bb-shadow-panel);
      animation: bb-fade 0.35s ease-out;
    }
    bb-logo {
      --logo-word-top: 6px;
      --logo-h: 92px;
      top: -1px;
      left: 40px;
    }
    @media (max-width: 560px) {
      :host {
        place-items: start center;
        padding: 16px 12px;
      }
      .sheet {
        padding: 112px 22px 28px;
      }
      bb-logo {
        left: 18px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Doorway {
  protected readonly look = inject(Look);
  private readonly books = inject(Books);

  private readonly popular = pagedResource({
    params: () => true,
    pageSize: COVERS,
    load: (_, page) => this.books.catalogue(null, page),
  });
  protected readonly wall = computed(() => this.popular.items());
}
