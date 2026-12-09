import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';

interface ToastMessage {
  id: number;
  text: string;
}

/** Short confirmations ("Profile saved"); announced to screen readers. */
@Injectable({ providedIn: 'root' })
export class Toasts {
  readonly messages = signal<ToastMessage[]>([]);
  private nextId = 0;

  show(text: string, durationMs = 3200): void {
    const id = ++this.nextId;
    this.messages.update((list) => [...list, { id, text }]);
    setTimeout(() => this.messages.update((list) => list.filter((m) => m.id !== id)), durationMs);
  }
}

@Component({
  selector: 'bb-toasts',
  template: `
    <div
      class="pointer-events-none fixed bottom-18 left-1/2 z-[120] grid -translate-x-1/2 gap-2"
      role="status"
      aria-live="polite"
    >
      @for (message of toasts.messages(); track message.id) {
        <p class="animate-up rounded-full bg-ink px-4.5 py-2.5 text-sm text-paper shadow-paper">
          {{ message.text }}
        </p>
      }
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastHost {
  protected readonly toasts = inject(Toasts);
}
