import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { type Page, type PageRequest, pagedResource } from '../../core/data/paged';
import { type PreviewBook, Readers, type SharedBook } from '../../core/readers/readers';
import { Badges } from '../../core/social/badges';
import { type Connection, Friends as FriendsService } from '../../core/social/friends';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { LoadMore } from '../../shared/ui/load-more';
import { PageHead, firstShown, uniqueBooks } from '../../shared/ui/page-head';
import { Person } from '../../shared/ui/person';
import { ReaderCard } from '../../shared/ui/reader-card';
import { Shines } from '../../shared/ui/shines';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const PAGE = 20;

type FriendOnShelf = Connection & { books: SharedBook[] };

/**
 * "Friends": requests waiting for an answer (Accept / Decline), the friends themselves with
 * their shelves, the books both keep first (Message / Remove), and requests the reader sent
 * (Withdraw). Every list is paged; only signed-in readers get here (requireAuth).
 */
@Component({
  selector: 'app-friends',
  imports: [NgTemplateOutlet, RouterLink, LoadMore, PageHead, Person, ReaderCard, Shines, Skeleton],
  templateUrl: './friends.html',
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Friends {
  private readonly friends = inject(FriendsService);
  private readonly readers = inject(Readers);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);

  /** The reader whose row is being changed (one action at a time). */
  protected readonly busy = signal<string | null>(null);

  protected readonly incoming = pagedResource({
    params: () => 'incoming' as const,
    pageSize: PAGE,
    load: (relation, page) => this.listShelves(relation, page),
  });

  protected readonly sent = pagedResource({
    params: () => 'sent' as const,
    pageSize: PAGE,
    load: (relation, page) => this.friends.list(relation, page),
  });

  protected readonly list = pagedResource({
    params: () => 'friend' as const,
    pageSize: PAGE,
    load: (relation, page) => this.listShelves(relation, page),
  });

  /** A list of readers with their shelves in miniature, the shared books first. */
  private async listShelves(
    relation: 'friend' | 'incoming',
    page: PageRequest,
  ): Promise<Page<FriendOnShelf>> {
    const { rows, ...rest } = await this.friends.list(relation, page);
    const shelves = await this.readers.sharedShelves(rows.map(({ id }) => id));
    return { rows: rows.map((row) => ({ ...row, books: shelves.get(row.id) ?? [] })), ...rest };
  }

  /** Every book on the shelves, for the light of the room. */
  protected readonly shelved = computed(() =>
    [...this.incoming.items(), ...this.list.items()].flatMap((reader) => reader.books),
  );
  protected readonly wall = firstShown<PreviewBook>(() => uniqueBooks(this.shelved()));

  protected shelfLabel(reader: FriendOnShelf): string {
    return $localize`:@@similar.shelf:Polica, zajedničke knjige prve: ${this.name(reader)}:name:`;
  }

  protected name(reader: Connection): string {
    return reader.display_name || reader.username;
  }

  protected accept(reader: Connection): Promise<void> {
    return this.run(
      reader,
      () => this.friends.accept(reader.id),
      $localize`:@@friend.toast.accepted:${this.name(reader)}:name: ti je sada prijatelj`,
    );
  }

  protected decline(reader: Connection): Promise<void> {
    return this.run(
      reader,
      () => this.friends.remove(reader.id),
      $localize`:@@friends.toast.declined:Zahtev odbijen`,
    );
  }

  protected withdraw(reader: Connection): Promise<void> {
    return this.run(
      reader,
      () => this.friends.remove(reader.id),
      $localize`:@@friend.toast.withdrawn:Zahtev povučen`,
    );
  }

  protected remove(reader: Connection): void {
    const name = this.name(reader);
    const data: ConfirmData = {
      title: $localize`:@@friend.remove.title:Ukloniti ${name}:name: iz prijatelja?`,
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
        reader,
        () => this.friends.remove(reader.id),
        $localize`:@@friend.toast.removed:Prijatelj uklonjen`,
      );
    });
  }

  private async run(
    reader: Connection,
    action: () => Promise<boolean>,
    message: string,
  ): Promise<void> {
    if (this.busy()) return;
    this.busy.set(reader.id);
    try {
      if (await action().catch(() => false)) {
        this.toasts.show(message);
        this.incoming.reload();
        this.sent.reload();
        this.list.reload();
        this.badges.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(null);
    }
  }
}
