import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  RESPONSE_INIT,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';
import { LucidePencil } from '@lucide/angular';

import { Auth, type Profile } from '../../core/auth/auth';
import { Shelf, type ShelfGroup } from '../../core/books/shelf';
import { shelfGenreFilter } from '../../core/books/shelf-genres';
import { shelfLookup } from '../../core/books/shelf-lookup';
import { pagedResource } from '../../core/data/paged';
import { AppSettled } from '../../core/data/settled';
import { onReturn } from '../../core/layout/kept-pages';
import { Profiles } from '../../core/profiles/profiles';
import { Readers } from '../../core/readers/readers';
import { Friends, type Relation } from '../../core/social/friends';
import { Messages } from '../../core/social/messages';
import { DEFAULT_DESCRIPTION, Seo } from '../../core/seo/seo';
import { Avatar } from '../../shared/ui/avatar';
import { BlockMenu } from '../../shared/ui/block-menu';
import { BookReviews } from '../../shared/ui/book-reviews';
import { FriendButton } from '../../shared/ui/friend-button';
import { Lost } from '../../shared/ui/lost';
import { PageHead, firstShown } from '../../shared/ui/page-head';
import { GenreFilter } from '../../shared/ui/genre-filter';
import { ShelfBooks } from '../../shared/ui/shelf-books';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';
import { ViewSwitch } from '../../shared/ui/view-switch';

type Tab = ShelfGroup | 'reviews';

const PAGE = 30;

/** A reader's public profile: who they are, the parts of their shelf and their reviews. */
@Component({
  selector: 'app-profile-page',
  imports: [
    Lost,
    RouterLink,
    LucidePencil,
    Avatar,
    BlockMenu,
    BookReviews,
    FriendButton,
    GenreFilter,
    PageHead,
    ShelfBooks,
    Skeleton,
    TabList,
    ViewSwitch,
  ],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly profiles = inject(Profiles);
  private readonly shelf = inject(Shelf);
  private readonly readers = inject(Readers);
  private readonly friends = inject(Friends);
  private readonly messages = inject(Messages);
  private readonly dialog = inject(Dialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  protected readonly auth = inject(Auth);

  /** Route parameter. */
  readonly username = input.required<string>();
  /** `?genre=` from the address. */
  readonly genre = input<string | undefined>();

  protected readonly tab = signal<Tab>('owned');
  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'owned', label: $localize`:@@profile.tab.owned:Polica` },
    { id: 'read', label: $localize`:@@profile.tab.read:Pročitano` },
    { id: 'trade', label: $localize`:@@profile.tab.trade:Za razmenu` },
    { id: 'wish', label: $localize`:@@profile.tab.wish:Želi` },
    { id: 'reviews', label: $localize`:@@profile.tab.reviews:Recenzije` },
  ];
  protected readonly tabLabel = computed(
    () => this.tabs.find((tab) => tab.id === this.tab())?.label ?? '',
  );

  private readonly loaded = resource({
    params: () => ({ username: this.username() }),
    loader: async ({ params }) => {
      const profile = await this.profiles.byUsername(params.username);
      if (!profile) {
        if (this.response) this.response.status = 404;
        return null;
      }
      return { profile, counts: await this.readers.counts(profile.id) };
    },
  });

  private readonly readerId = computed(() => this.loaded.value()?.profile.id);

  private readonly group = computed<ShelfGroup>(() => {
    const tab = this.tab();
    return tab === 'reviews' ? 'owned' : tab;
  });

  protected readonly genres = shelfGenreFilter({
    reader: this.readerId,
    group: this.group,
    total: () => this.counts()[this.group()],
    chosen: this.genre,
  });

  protected readonly entries = pagedResource({
    params: () => {
      const id = this.readerId();
      return id && this.genres.ready()
        ? { id, group: this.group(), genre: this.genres.active() }
        : undefined;
    },
    pageSize: PAGE,
    load: ({ id, ...query }, page) => this.shelf.entries(id, query, page),
  });

  protected readonly wall = firstShown(
    () => this.entries.items().map((entry) => entry.book),
    this.readerId,
  );

  /** The visitor's own status of each book, for "U biblioteku" / "Želim". */
  protected readonly myShelf = shelfLookup(() =>
    this.isMe() ? [] : this.entries.items().map((entry) => entry.book.id),
  );

  /** The signed-in reader's relation to this reader ('none' for guests). */
  private readonly relationOf = resource({
    params: () => {
      const id = this.readerId();
      return id ? `${id}|${this.auth.user()?.id ?? ''}` : undefined;
    },
    loader: ({ params }) => this.friends.relation(params.split('|')[0]),
  });
  protected readonly relation = linkedSignal<Relation | undefined>(() =>
    this.relationOf.hasValue() ? this.relationOf.value() : undefined,
  );

  /** Whether the signed-in reader may write to this reader (friends or a trade, no block). */
  private readonly canWriteOf = resource({
    params: () => {
      const id = this.readerId();
      const me = this.auth.user()?.id;
      return id && me && id !== me ? id : undefined;
    },
    loader: ({ params: id }) => this.messages.canMessage(id),
  });
  protected readonly canWrite = computed(
    () => this.canWriteOf.hasValue() && this.canWriteOf.value() === true,
  );

  protected readonly reviews = pagedResource({
    params: () => (this.tab() === 'reviews' ? this.readerId() : undefined),
    pageSize: PAGE,
    load: (id, page) => this.readers.reviews(id, page),
  });

  /** The profile as loaded, replaced by the saved one after editing. */
  protected readonly profile = linkedSignal<Profile | null>(
    () => this.loaded.value()?.profile ?? null,
  );
  protected readonly notFound = computed(
    () => this.loaded.hasValue() && this.loaded.value() === null,
  );
  protected readonly isMe = computed(() => {
    const profile = this.profile();
    return !!profile && profile.id === this.auth.user()?.id;
  });

  protected readonly counts = computed<Record<Tab, number>>(() => {
    const counts = this.loaded.value()?.counts;
    return {
      owned: counts?.owned_count ?? 0,
      read: counts?.read_count ?? 0,
      trade: counts?.trade_count ?? 0,
      wish: counts?.wishlist_count ?? 0,
      reviews: counts?.review_count ?? 0,
    };
  });

  constructor() {
    const seo = inject(Seo);
    // the router gives a page that is shown again the title of its route
    const returns = signal(0);
    onReturn(() => {
      returns.update((value) => value + 1);
      this.loaded.reload();
      this.relationOf.reload();
      this.canWriteOf.reload();
    });
    effect(() => {
      returns();
      const profile = this.profile();
      if (profile) {
        const name = profile.display_name || profile.username;
        seo.set({
          title: `${name} (@${profile.username}) · BuildBookz`,
          description: $localize`:@@meta.profile:Polica čitaoca ${name}:name: na BuildBookz-u: knjige koje ima, knjige koje želi i recenzije.`,
          image: profile.avatar_url,
          type: 'profile',
        });
      } else if (this.notFound()) {
        seo.set({
          title: $localize`:@@title.notFound:Stranica nije pronađena · BuildBookz`,
          description: DEFAULT_DESCRIPTION,
          noindex: true,
        });
      }
    });
  }

  /** After a friendship or block action: the new relation, and whether they may now write. */
  protected relationChanged(relation: Relation): void {
    this.relation.set(relation);
    this.canWriteOf.reload();
  }

  /** After the reader changed what one of their own copies is like, or took an offer back. */
  protected refresh(): void {
    this.entries.reload();
    this.loaded.reload();
    this.genres.reload();
  }

  protected handleLine(profile: Profile): string {
    return [`@${profile.username}`, profile.city].filter(Boolean).join(' · ');
  }

  protected async edit(): Promise<void> {
    // loaded only now: most visits never edit a profile
    const { EditProfileDialog } = await import('./edit-profile-dialog');
    if (this.destroyRef.destroyed || this.dialog.openDialogs.length) return;
    const ref = this.dialog.open<Profile>(EditProfileDialog, {
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      autoFocus: 'first-tabbable',
      ariaLabelledBy: 'edit-profile-title',
    });
    ref.closed.subscribe((saved) => {
      if (saved) this.profile.set(saved);
    });
  }
}
