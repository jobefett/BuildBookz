import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { Avatar, type AvatarPerson } from './avatar';

export type EntryReader = AvatarPerson;

/**
 * The inside of one numbered reader line in an `.bb-index` list:
 * `<li><a [routerLink]="['/u', r.username]"><bb-reader-entry [reader]="r">…</bb-reader-entry></a></li>`.
 * The host has `display: contents`, so its three parts are the link's grid cells. The element
 * with `bbCol` goes to the middle column (hidden on narrow screens), an element with `bbSub`
 * replaces the small line under the name, other content goes to the right.
 */
@Component({
  selector: 'bb-reader-entry',
  imports: [Avatar],
  template: `
    <span class="flex min-w-0 items-center gap-3">
      <bb-avatar [person]="reader()" [size]="36" />
      <span class="min-w-0">
        <b class="block truncate text-xl leading-tight font-medium">{{
          reader().display_name || reader().username
        }}</b>
        <small class="block truncate text-[13px] text-muted"
          ><ng-content select="[bbSub]">{{ handle() }}</ng-content></small
        >
      </span>
    </span>
    <span class="bb-index-col truncate text-xs tracking-[0.12em] text-muted uppercase">
      <ng-content select="[bbCol]" />
    </span>
    <span class="flex items-center justify-end gap-3">
      <ng-content />
    </span>
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderEntry {
  readonly reader = input.required<EntryReader>();
  /** The small line under the name; defaults to the @username. */
  readonly sub = input<string | null>(null);

  protected handle(): string {
    return this.sub() ?? (this.reader().username ? `@${this.reader().username}` : '');
  }
}
