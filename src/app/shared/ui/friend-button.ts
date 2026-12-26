import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { waitOf } from '../../core/data/too-many';
import { tooManyText } from '../../core/data/too-many-text';
import { Badges } from '../../core/social/badges';
import { Friends, type Relation } from '../../core/social/friends';
import { ConfirmDialog, type ConfirmData } from './confirm-dialog';
import { Toasts } from './toast';

export interface FriendReader {
  id: string;
  username: string;
  display_name: string;
}

/**
 * The friendship action for one reader: Connect → Request sent (withdraws) →
 * Accept (for an incoming request) → Friend ✓ (asks, then removes). A guest is sent to sign-in.
 * The reader's name is part of every button's accessible name, so a list of them is clear.
 */
@Component({
  selector: 'bb-friend-button',
  template: `
    @switch (relation()) {
      @case ('friend') {
        <button
          type="button"
          class="bb-btn bb-btn-sm bb-btn-done"
          [disabled]="busy()"
          (click)="remove()"
        >
          <ng-container i18n="@@friend.friend">Prijatelj ✓</ng-container>
          &ngsp;<span class="sr-only" i18n="@@friend.removeHint">(ukloni {{ name() }})</span>
        </button>
      }
      @case ('sent') {
        <button
          type="button"
          class="bb-btn bb-btn-sm bb-btn-done"
          [disabled]="busy()"
          (click)="withdraw()"
        >
          <ng-container i18n="@@friend.sent">Zahtev poslat</ng-container>
          &ngsp;<span class="sr-only" i18n="@@friend.withdrawHint"
            >(povuci zahtev za {{ name() }})</span
          >
        </button>
      }
      @case ('incoming') {
        <button
          type="button"
          class="bb-btn bb-btn-sm bb-btn-primary"
          [disabled]="busy()"
          (click)="accept()"
        >
          <ng-container i18n="@@friend.accept">Prihvati</ng-container>
          &ngsp;<span class="sr-only" i18n="@@friend.acceptHint">zahtev od {{ name() }}</span>
        </button>
      }
      @case ('blocked') {
        <!-- the reader blocked them: unblocking is in the "⋯" menu or on the messages page -->
        <span class="self-center text-sm text-muted" i18n="@@friend.blocked">Blokiran</span>
      }
      @case ('none') {
        <button type="button" class="bb-btn bb-btn-sm" [disabled]="busy()" (click)="connect()">
          <ng-container i18n="@@friend.connect">Poveži se</ng-container>
          &ngsp;<span class="sr-only" i18n="@@friend.connectHint">sa {{ name() }}</span>
        </button>
      }
    }
  `,
  host: { class: 'contents' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FriendButton {
  private readonly friends = inject(Friends);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);

  readonly reader = input.required<FriendReader>();
  /** The current relation; nothing is shown while it is unknown. */
  readonly relation = input<Relation | undefined>();
  /** The new relation after an action succeeded. */
  readonly changed = output<Relation>();

  protected readonly busy = signal(false);

  protected name(): string {
    return this.reader().display_name || this.reader().username;
  }

  protected connect(): Promise<void> {
    return this.run(
      () => this.friends.request(this.reader().id),
      'sent',
      $localize`:@@friend.toast.sent:Zahtev poslat: ${this.name()}:name:`,
    );
  }

  protected withdraw(): Promise<void> {
    return this.run(
      () => this.friends.remove(this.reader().id),
      'none',
      $localize`:@@friend.toast.withdrawn:Zahtev povučen`,
    );
  }

  protected accept(): Promise<void> {
    return this.run(
      () => this.friends.accept(this.reader().id),
      'friend',
      $localize`:@@friend.toast.accepted:${this.name()}:name: ti je sada prijatelj`,
    );
  }

  protected remove(): void {
    const data: ConfirmData = {
      title: $localize`:@@friend.remove.title:Ukloniti ${this.name()}:name: iz prijatelja?`,
      message: $localize`:@@friend.remove.message:Više nećete biti prijatelji. Uvek možete ponovo da se povežete.`,
      confirm: $localize`:@@friend.remove.confirm:Ukloni`,
    };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe((yes) => {
      if (!yes) return;
      void this.run(
        () => this.friends.remove(this.reader().id),
        'none',
        $localize`:@@friend.toast.removed:Prijatelj uklonjen`,
      );
    });
  }

  private async run(
    action: () => Promise<boolean>,
    next: Relation,
    message: string,
  ): Promise<void> {
    if (this.busy()) return;
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: { next: this.router.url } });
      return;
    }
    this.busy.set(true);
    try {
      const done = await action().catch((error: unknown) => waitOf(error) ?? false);
      if (done === true) {
        this.changed.emit(next);
        this.toasts.show(message);
        this.badges.refresh();
      } else {
        this.toasts.show(
          done === false
            ? $localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`
            : tooManyText(done),
        );
      }
    } finally {
      this.busy.set(false);
    }
  }
}
