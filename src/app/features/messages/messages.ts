import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { Badges } from '../../core/social/badges';
import { type BlockedReader, Blocks } from '../../core/social/blocks';
import { Live } from '../../core/social/live';
import { type Conversation, Messages as MessagesService } from '../../core/social/messages';
import { Avatar } from '../../shared/ui/avatar';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const PAGE = 20;

/**
 * "Messages": on the left the reader's conversations, the most recent first, with the unread
 * count of each (live: a new message moves its conversation to the top), or the readers they
 * blocked (`?tab=blocked`, Unblock); on the right the open conversation (a child route, so the
 * list stays while the reader goes from one to another). A phone shows one of the two at a
 * time. Only signed-in readers get here (requireAuth).
 */
@Component({
  selector: 'app-messages',
  imports: [RouterLink, RouterOutlet, DatePipe, Avatar, LoadMore, Skeleton],
  templateUrl: './messages.html',
  styleUrl: './messages.css',
  host: { class: 'bb-wide block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Messages {
  private readonly messages = inject(MessagesService);
  private readonly blocks = inject(Blocks);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly auth = inject(Auth);
  private readonly route = inject(ActivatedRoute);

  /** The username of the reader whose conversation is open. */
  protected readonly open = toSignal(
    inject(Router).events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(() => this.openNow()),
    ),
    { initialValue: this.openNow() },
  );

  /** `?tab=` from the address. */
  readonly tab = input<string | undefined>();
  protected readonly view = computed(() =>
    this.tab() === 'blocked' ? ('blocked' as const) : ('conversations' as const),
  );

  protected readonly busy = signal<string | null>(null);

  protected readonly conversations = pagedResource({
    params: () =>
      this.auth.user() && this.view() === 'conversations' ? this.auth.user()?.id : undefined,
    pageSize: PAGE,
    load: (_user, page) => this.messages.conversations(page),
  });

  protected readonly blocked = pagedResource({
    params: () =>
      this.auth.user() && this.view() === 'blocked' ? this.auth.user()?.id : undefined,
    pageSize: PAGE,
    load: (_user, page) => this.blocks.list(page),
  });

  /** No conversation yet and none being started: a hint instead of two empty panes. */
  protected readonly empty = computed(
    () =>
      !this.open() &&
      this.view() === 'conversations' &&
      this.conversations.ready() &&
      !this.conversations.items().length,
  );

  /** Today's messages show the time, older ones the date. */
  protected readonly today = new Date().toDateString();

  constructor() {
    // a message arrived, was deleted or read (here or in another tab): the order, the last
    // message or the unread counts changed
    inject(Live)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.type !== 'badges' && this.view() === 'conversations') this.conversations.reload();
      });
  }

  private openNow(): string | null {
    return this.route.snapshot.firstChild?.paramMap.get('username') ?? null;
  }

  protected name(reader: { display_name: string; username: string }): string {
    return reader.display_name || reader.username;
  }

  protected isToday(iso: string): boolean {
    return new Date(iso).toDateString() === this.today;
  }

  protected async unblock(reader: BlockedReader): Promise<void> {
    if (this.busy()) return;
    this.busy.set(reader.id);
    try {
      if (await this.blocks.unblock(reader.id).catch(() => false)) {
        this.toasts.show(
          $localize`:@@block.toast.unblocked:Odblokirano: ${this.name(reader)}:name:`,
        );
        this.blocked.reload();
        this.badges.refresh();
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    } finally {
      this.busy.set(null);
    }
  }

  protected preview(conversation: Conversation): string {
    return conversation.last_deleted
      ? $localize`:@@messages.deleted:Poruka je obrisana`
      : (conversation.last_body ?? '');
  }
}
