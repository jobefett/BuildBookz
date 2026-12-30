import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  PLATFORM_ID,
  RESPONSE_INIT,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DatePipe, isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { pagedResource } from '../../core/data/paged';
import { waitOf } from '../../core/data/too-many';
import { tooManyMessagesText } from '../../core/data/too-many-text';
import { Profiles } from '../../core/profiles/profiles';
import { DEFAULT_DESCRIPTION, Seo } from '../../core/seo/seo';
import { Badges } from '../../core/social/badges';
import { Blocks } from '../../core/social/blocks';
import { Live, type LiveEvent } from '../../core/social/live';
import { type Message, Messages, mergeThread, seenMessageId } from '../../core/social/messages';
import { MESSAGE_MAX, messageSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';
import { Avatar } from '../../shared/ui/avatar';
import { BlockReader } from '../../shared/ui/block-reader';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { ReaderMenu } from '../../shared/ui/reader-menu';
import { Skeleton } from '../../shared/ui/skeleton';
import { Toasts } from '../../shared/ui/toast';

const PAGE = 30;

/**
 * One conversation, the right side of "Messages": the messages, oldest first in a box that starts at the bottom ("Show
 * older" at the top), new ones arriving live, "Seen" under the reader's last message once the
 * other reader read it, Delete on the reader's own messages, Report on the other's, and the box to write in, or a
 * note why writing is not possible (no friendship or trade request, or a block).
 */
@Component({
  selector: 'app-conversation',
  imports: [RouterLink, DatePipe, ReactiveFormsModule, Avatar, ReaderMenu, Skeleton],
  templateUrl: './conversation.html',
  styleUrl: './conversation.css',
  host: { '(document:visibilitychange)': 'markRead()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Conversation {
  private readonly profiles = inject(Profiles);
  private readonly messages = inject(Messages);
  private readonly blocks = inject(Blocks);
  private readonly blocking = inject(BlockReader);
  private readonly badges = inject(Badges);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly document = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  private readonly auth = inject(Auth);

  /** Route parameter. */
  readonly username = input.required<string>();

  /** The menu next to the name. */
  private readonly menu = viewChild(ReaderMenu);

  protected readonly max = MESSAGE_MAX;
  /** The composer's error, only after an empty send. */
  protected composerError(): string {
    return this.tried() ? errorOf(this.text) : '';
  }

  private readonly loaded = resource({
    params: () => ({ username: this.username(), me: this.auth.user()?.id ?? null }),
    loader: async ({ params }) => {
      const profile = await this.profiles.byUsername(params.username);
      if (!profile?.username || profile.id === params.me) {
        if (this.response) this.response.status = 404;
        return null;
      }
      return profile;
    },
  });

  protected readonly reader = computed(() => this.loaded.value() ?? null);
  protected readonly notFound = computed(
    () => this.loaded.hasValue() && this.loaded.value() === null,
  );
  private readonly otherId = computed(() => this.reader()?.id);
  protected readonly me = computed(() => this.auth.user()?.id ?? '');
  protected readonly name = computed(() => {
    const reader = this.reader();
    return reader ? reader.display_name || reader.username || '' : '';
  });

  /** Whether the reader may write here now, and whether they blocked the other reader. */
  protected readonly access = resource({
    params: () => this.otherId(),
    loader: async ({ params: id }) => {
      const [allowed, blocked] = await Promise.all([
        this.messages.canMessage(id),
        this.blocks.isBlocked(id),
      ]);
      return { allowed, blocked };
    },
  });
  protected readonly allowed = computed(() =>
    this.access.hasValue() ? this.access.value().allowed : false,
  );
  protected readonly blocked = linkedSignal(() =>
    this.access.hasValue() ? this.access.value().blocked : false,
  );

  /** The loaded pages, newest first. */
  protected readonly pages = pagedResource({
    params: () => this.otherId(),
    pageSize: PAGE,
    load: (id, page) => this.messages.thread(id, page),
  });
  /** Messages sent here or received live since the pages loaded. */
  private readonly live = linkedSignal<string | undefined, Message[]>({
    source: this.otherId,
    computation: () => [],
  });
  /** Deletions received live: message id → when. */
  private readonly deleted = linkedSignal<string | undefined, ReadonlyMap<string, string>>({
    source: this.otherId,
    computation: () => new Map(),
  });
  protected readonly thread = computed(() =>
    mergeThread(this.pages.items(), this.live(), this.deleted()),
  );

  private readonly seen = resource({
    params: () => this.otherId(),
    loader: ({ params: id }) => this.messages.seenAt(id),
  });
  private readonly seenAt = linkedSignal(() => (this.seen.hasValue() ? this.seen.value() : null));
  /** The reader's last message, when the other reader has read it. */
  protected readonly seenId = computed(() =>
    seenMessageId(this.thread(), this.me(), this.seenAt()),
  );

  protected readonly text = new FormControl('', {
    nonNullable: true,
    validators: [zodValidator(messageSchema)],
  });
  protected readonly sending = signal(false);
  /** Set by an empty send: only then does the composer show its error (not on every blur). */
  private readonly tried = signal(false);
  /** Read out by screen readers when a message arrives (the list itself is not a live region). */
  protected readonly announcement = signal('');

  protected readonly threadLabel = computed(
    () => $localize`:@@messages.threadLabel:Poruke sa ${this.name()}:name:`,
  );

  constructor() {
    const seo = inject(Seo);
    effect(() => {
      const name = this.name();
      if (name) {
        seo.set({
          title: $localize`:@@title.conversation:${name}:name: · Poruke · BuildBookz`,
          description: DEFAULT_DESCRIPTION,
          noindex: true,
        });
      } else if (this.notFound()) {
        seo.set({
          title: $localize`:@@title.notFound:Stranica nije pronađena · BuildBookz`,
          description: DEFAULT_DESCRIPTION,
          noindex: true,
        });
      }
    });

    // the conversation counts as read once it is on screen
    effect(() => {
      const id = this.otherId();
      if (this.browser && id && this.pages.ready()) untracked(() => void this.markRead());
    });

    // what was written to one reader must not go to the next
    effect(() => {
      this.otherId();
      untracked(() => {
        this.text.reset('');
        this.tried.set(false);
      });
    });

    inject(Live)
      .events.pipe(takeUntilDestroyed())
      .subscribe((event) => this.onLive(event));
  }

  protected mine(message: Message): boolean {
    return message.sender_id === this.me();
  }

  /** Whether a message starts a new day (it then gets the date above it). */
  protected newDay(index: number): boolean {
    const thread = this.thread();
    if (index === 0) return true;
    return (
      new Date(thread[index - 1].created_at).toDateString() !==
      new Date(thread[index].created_at).toDateString()
    );
  }

  /** Enter sends, Shift+Enter starts a new line. */
  protected enter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    event.preventDefault();
    void this.send();
  }

  protected async send(): Promise<void> {
    const id = this.otherId();
    if (!id || this.sending()) return;
    this.tried.set(true);
    this.text.markAsTouched();
    if (this.text.invalid) return;
    this.sending.set(true);
    try {
      const sent = await this.messages.send(id, this.text.value).catch(waitOf);
      if (typeof sent === 'number') {
        // the text stays in the box
        this.toasts.show(tooManyMessagesText(sent));
      } else if (sent) {
        this.add(sent);
        this.text.reset('');
        this.tried.set(false);
      } else {
        this.toasts.show($localize`:@@messages.toast.notSent:Poruka nije poslata.`);
        // perhaps the friendship ended or a block came in meanwhile
        this.access.reload();
      }
    } finally {
      this.sending.set(false);
    }
  }

  protected remove(message: Message): void {
    const data: ConfirmData = {
      title: $localize`:@@messages.remove.title:Obrisati poruku?`,
      message: $localize`:@@messages.remove.message:Tekst nestaje kod oba čitaoca; na njegovom mestu ostaje oznaka da je poruka obrisana.`,
      confirm: $localize`:@@messages.remove.confirm:Obriši`,
    };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe(async (yes) => {
      if (!yes) return;
      if (await this.messages.remove(message.id).catch(() => false)) {
        this.markDeleted(message.id, new Date().toISOString());
        this.toasts.show($localize`:@@messages.toast.removed:Poruka obrisana`);
      } else {
        this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
      }
    });
  }

  protected async unblock(): Promise<void> {
    const id = this.otherId();
    if (!id) return;
    if (await this.blocking.unblock(id, this.name())) this.blockChanged(false);
  }

  /** Through the menu next to the name, which also offers to block the other reader. */
  protected async report(message: Message): Promise<void> {
    const id = this.otherId();
    if (!id) return;
    await this.menu()?.report({
      kind: 'message',
      author: { id, name: this.name() },
      message: message.id,
      text: message.body ?? '',
    });
  }

  protected blockChanged(blocked: boolean): void {
    this.blocked.set(blocked);
    this.access.reload();
  }

  /** Marks the conversation read while the page is visible (also when the tab comes back). */
  protected async markRead(): Promise<void> {
    const id = this.otherId();
    if (!this.browser || !id || this.document.visibilityState !== 'visible') return;
    await this.messages.markRead(id).catch(() => undefined);
    this.badges.refresh();
  }

  private onLive(event: LiveEvent): void {
    const other = this.otherId();
    const me = this.me();
    if (!other) return;
    switch (event.type) {
      case 'message': {
        const message = event.message;
        if (!isBetween(message, me, other)) return;
        this.add(message);
        if (message.sender_id === other) {
          this.announce(message);
          void this.markRead();
        }
        return;
      }
      case 'message_deleted':
        if (isBetween(event, me, other)) this.markDeleted(event.id, event.deleted_at);
        return;
      case 'read':
        if (event.user_id === other && event.other_id === me) this.seenAt.set(event.read_at);
        return;
      case 'badges':
        // a friendship or trade request changed: perhaps the two may (no longer) write
        this.access.reload();
        return;
      case 'resync':
        this.pages.reload();
        this.seen.reload();
        this.access.reload();
        return;
    }
  }

  private add(message: Message): void {
    this.live.update((list) => (list.some((m) => m.id === message.id) ? list : [...list, message]));
  }

  private markDeleted(id: string, when: string): void {
    this.deleted.update((map) => new Map(map).set(id, when));
  }

  private announce(message: Message): void {
    const text = message.body ?? '';
    // a new value each time, so the same text is read out again
    this.announcement.set('');
    setTimeout(() =>
      this.announcement.set(
        $localize`:@@messages.announce:Nova poruka od ${this.name()}:name:: ${text}:text:`,
      ),
    );
  }
}

function isBetween(
  message: { sender_id: string; recipient_id: string },
  me: string,
  other: string,
): boolean {
  return (
    (message.sender_id === me && message.recipient_id === other) ||
    (message.sender_id === other && message.recipient_id === me)
  );
}
