import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Look } from '../../core/theme/look';

/**
 * The shape of the list that is loading: a line per book, books in the chosen view, readers in
 * lines or on cards with their shelf, or text.
 */
export type SkeletonKind = 'book' | 'books' | 'reader' | 'card' | 'text';

/**
 * Grey outlines of the rows a list is about to show, while its first page (or the next one)
 * loads in the browser. Screen readers hear "Loading…" once; the shapes are hidden from them.
 * The shimmer stops when reduced motion is preferred.
 */
@Component({
  selector: 'bb-skeleton',
  template: `
    <span class="sr-only" i18n="@@list.loading">Učitavanje…</span>
    @switch (shape()) {
      @case ('covers') {
        <div
          class="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] gap-x-4.5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(158px,1fr))] sm:gap-x-7.5 sm:gap-y-11"
          aria-hidden="true"
        >
          @for (i of items(); track i) {
            <div>
              <div class="bb-skel aspect-[2/3] w-full rounded-[3px]"></div>
              <div class="bb-skel mt-3 h-3.5 w-4/5"></div>
              <div class="bb-skel mt-2 h-3 w-1/2"></div>
            </div>
          }
        </div>
      }
      @case ('list') {
        <div aria-hidden="true">
          @for (i of items(); track i) {
            <div class="flex items-center gap-4.5 border-b border-line py-[5px] sm:px-2.5">
              <div class="bb-skel h-[45px] w-[30px] shrink-0"></div>
              <div class="flex-1">
                <div class="bb-skel h-4" [style.width.%]="45 - (i % 3) * 8"></div>
                <div class="bb-skel mt-2 h-3 w-1/5"></div>
              </div>
            </div>
          }
        </div>
      }
      @case ('shelf') {
        <div class="flex h-[306px] items-end gap-0.5 px-3 pb-[30px]" aria-hidden="true">
          @for (i of items(); track i) {
            <div class="bb-skel w-9 shrink-0" [style.height.px]="186 + ((i * 5) % 6) * 8"></div>
          }
        </div>
      }
      @case ('card') {
        <div class="grid gap-3.5" aria-hidden="true">
          @for (i of items(); track i) {
            <div
              class="flex min-h-[98px] items-center gap-5 rounded-[var(--bb-radius-l)] border border-line bg-surface px-5.5"
            >
              <div class="bb-skel size-11 shrink-0 rounded-full"></div>
              <div class="w-1/4 min-w-[120px]">
                <div class="bb-skel h-4.5" [style.width.%]="90 - (i % 3) * 14"></div>
                <div class="bb-skel mt-2 h-3 w-1/2"></div>
              </div>
              <div class="bb-skel hidden h-11 flex-1 sm:block"></div>
            </div>
          }
        </div>
      }
      @case ('reader') {
        <div class="max-w-[900px]" aria-hidden="true">
          @for (i of items(); track i) {
            <div class="flex items-center gap-3 border-b border-line py-3.5">
              <div class="bb-skel size-10 shrink-0 rounded-full"></div>
              <div class="flex-1">
                <div class="bb-skel h-4" [style.width.%]="45 - (i % 3) * 8"></div>
                <div class="bb-skel mt-2 h-3 w-1/4"></div>
              </div>
            </div>
          }
        </div>
      }
      @default {
        <div class="flex max-w-[640px] flex-col gap-7" aria-hidden="true">
          @for (i of items(); track i) {
            <div>
              <div class="bb-skel h-4 w-1/3"></div>
              <div class="bb-skel mt-3 h-3 w-full"></div>
              <div class="bb-skel mt-2 h-3" [style.width.%]="80 - (i % 3) * 15"></div>
            </div>
          }
        </div>
      }
    }
  `,
  host: { class: 'block', role: 'status' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Skeleton {
  private readonly look = inject(Look);

  readonly kind = input<SkeletonKind>('book');
  readonly rows = input(4);

  protected readonly shape = computed(() => {
    const kind = this.kind();
    if (kind === 'books') return this.look.view();
    return kind === 'book' ? 'list' : kind;
  });
  protected readonly items = computed(() => Array.from({ length: this.rows() }, (_, i) => i));
}
