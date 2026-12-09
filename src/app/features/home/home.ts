import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';

const paperBook = (x: number, top: number, w: number) => ({
  x,
  top,
  w,
  side: `${x + w},${top} ${x + w + 14},${top - 8} ${x + w + 14},262 ${x + w},270`,
});

/**
 * Home: guests see the invitation with paper books, signed-in readers a welcome with the
 * extruded wordmark. Search and popular books arrive with the catalogue (phases 5 and 7).
 */
@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly auth = inject(Auth);

  protected readonly paperBooks = [
    paperBook(60, 86, 38),
    paperBook(112, 96, 34),
    paperBook(160, 80, 42),
    paperBook(216, 104, 30),
  ];

  protected readonly firstName = computed(() => {
    const profile = this.auth.profile();
    return profile?.display_name.split(' ')[0] || profile?.username || '';
  });

  private readonly pointer = signal<{ x: number; y: number } | null>(null);
  protected readonly monoTransform = computed(() => {
    const p = this.pointer();
    return p ? `rotateY(${-14 + p.x * 16}deg) rotateX(${4 - p.y * 10}deg)` : null;
  });

  /** The wordmark follows the cursor a little (not with reduced motion). */
  protected tilt(event: MouseEvent): void {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    this.pointer.set({
      x: (event.clientX - box.left) / box.width - 0.5,
      y: (event.clientY - box.top) / box.height - 0.5,
    });
  }

  protected resetTilt(): void {
    this.pointer.set(null);
  }
}
