import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';

import { Supabase } from '../../core/supabase/supabase';
import { hashOf } from './hash';

export interface AvatarPerson {
  id: string;
  display_name: string;
  username: string | null;
  avatar_url: string | null;
}

/** The reader's photo, or their initials on a colour derived from their id. */
@Component({
  selector: 'bb-avatar',
  template: `
    @if (src(); as url) {
      <img
        class="block rounded-full object-cover"
        [src]="url"
        [width]="size()"
        [height]="size()"
        [style.width.px]="size()"
        [style.height.px]="size()"
        alt=""
      />
    } @else {
      <span
        class="inline-grid place-items-center rounded-full font-semibold tracking-[0.02em] text-white"
        [style.width.px]="size()"
        [style.height.px]="size()"
        [style.font-size.px]="size() * 0.38"
        [style.background]="'var(--bb-av-' + colour() + ')'"
        aria-hidden="true"
        >{{ initials() }}</span
      >
    }
  `,
  host: { class: 'inline-block shrink-0 rounded-full' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
  private readonly supabase = inject(Supabase);

  readonly person = input.required<AvatarPerson>();
  readonly size = input(40);

  /** Only images from our own storage are shown (no arbitrary external URLs). */
  protected readonly src = computed(() => {
    const url = this.person().avatar_url;
    const base = this.supabase.config?.url;
    return url && base && url.startsWith(`${base}/storage/v1/object/public/avatars/`) ? url : null;
  });

  protected readonly initials = computed(() => {
    const p = this.person();
    const name = p.display_name.trim() || p.username || '?';
    return name
      .split(/\s+/)
      .map((part) => part[0] ?? '')
      .slice(0, 2)
      .join('')
      .toUpperCase();
  });

  protected readonly colour = computed(() => (hashOf(this.person().id) % 6) + 1);
}
