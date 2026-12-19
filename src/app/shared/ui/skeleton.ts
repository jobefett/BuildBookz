import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** The shape of the list that is loading. */
export type SkeletonKind = 'book' | 'cover' | 'reader' | 'text';

/**
 * Grey outlines of the rows a list is about to show, while its first page (or the next one)
 * loads in the browser. Screen readers hear "Loading…" once; the shapes are hidden from them.
 * The shimmer stops when reduced motion is preferred.
 */
@Component({
  selector: 'bb-skeleton',
  template: `
    <span class="sr-only" i18n="@@list.loading">Učitavanje…</span>
    @switch (kind()) {
      @case ('cover') {
        <div
          class="grid grid-cols-[repeat(auto-fill,minmax(118px,1fr))] gap-x-6 gap-y-8.5"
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
      @case ('book') {
        <div class="flex max-w-[640px] flex-col gap-6.5" aria-hidden="true">
          @for (i of items(); track i) {
            <div class="flex min-h-[74px] items-center gap-5.5 rounded-md bg-surface-2/50 px-6">
              <div class="bb-skel h-16 w-11 shrink-0 rounded-[3px]"></div>
              <div class="flex-1">
                <div class="bb-skel h-4" [style.width.%]="60 - (i % 3) * 10"></div>
                <div class="bb-skel mt-2 h-3 w-1/3"></div>
              </div>
            </div>
          }
        </div>
      }
      @case ('reader') {
        <div class="max-w-[720px] border-t border-line-2" aria-hidden="true">
          @for (i of items(); track i) {
            <div class="flex items-center gap-4 border-b border-line py-[18px]">
              <div class="bb-skel h-3 w-6"></div>
              <div class="bb-skel size-9 shrink-0 rounded-full"></div>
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
  readonly kind = input<SkeletonKind>('book');
  readonly rows = input(4);

  protected readonly items = computed(() => Array.from({ length: this.rows() }, (_, i) => i));
}
