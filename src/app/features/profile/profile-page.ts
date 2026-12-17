import {
  ChangeDetectionStrategy,
  Component,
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

import { Auth, type Profile } from '../../core/auth/auth';
import { Shelf, type ShelfGroup } from '../../core/books/shelf';
import { pagedResource } from '../../core/data/paged';
import { AppSettled } from '../../core/data/settled';
import { Profiles } from '../../core/profiles/profiles';
import { Readers } from '../../core/readers/readers';
import { Friends, type Relation } from '../../core/social/friends';
import { Messages } from '../../core/social/messages';
import { DEFAULT_DESCRIPTION, Seo } from '../../core/seo/seo';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { BlockMenu } from '../../shared/ui/block-menu';
import { BookRow } from '../../shared/ui/book-row';
import { FriendButton } from '../../shared/ui/friend-button';
import { LoadMore } from '../../shared/ui/load-more';
import { Skeleton } from '../../shared/ui/skeleton';
import { TabList } from '../../shared/ui/tab-list';
import { Stars } from '../../shared/ui/stars';
import { EditProfileDialog } from './edit-profile-dialog';
import { ProfileData } from './profile-data';

type Tab = 'books' | 'trade' | 'wish' | 'reviews';

const PAGE = 30;

/** A reader's public profile: who they are, their shelf and their reviews. */
@Component({
  selector: 'app-profile-page',
  imports: [
    RouterLink,
    Avatar,
    BlockMenu,
    BookCover,
    BookRow,
    FriendButton,
    LoadMore,
    Stars,
    Skeleton,
    TabList,
  ],
  templateUrl: './profile-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  /** Placeholders wait until the server-rendered page is hydrated (see AppSettled). */
  protected readonly settled = inject(AppSettled).settled;

  private readonly profiles = inject(Profiles);
  private readonly data = inject(ProfileData);
  private readonly shelf = inject(Shelf);
  private readonly readers = inject(Readers);
  private readonly friends = inject(Friends);
  private readonly messages = inject(Messages);
  private readonly dialog = inject(Dialog);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  protected readonly auth = inject(Auth);

  /** Route parameter. */
  readonly username = input.required<string>();

  protected readonly tab = signal<Tab>('books');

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

  /** The shelf tab: every book, the books offered for trade, or the wishlist. */
  private readonly group = computed<ShelfGroup>(() => {
    const tab = this.tab();
    return tab === 'trade' || tab === 'wish' ? tab : 'all';
  });

  protected readonly entries = pagedResource({
    params: () => {
      const id = this.readerId();
      return id ? { id, group: this.group() } : undefined;
    },
    pageSize: PAGE,
    load: ({ id, group }, page) => this.shelf.entries(id, { group }, page),
  });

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
    params: () => this.readerId(),
    pageSize: PAGE,
    load: (id, page) => this.data.reviews(id, page),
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

  protected readonly counts = computed(() => {
    const counts = this.loaded.value()?.counts;
    return {
      owned: counts?.owned_count ?? 0,
      read: counts?.read_count ?? 0,
      reviews: counts?.review_count ?? 0,
      books: counts?.book_count ?? 0,
      trade: counts?.trade_count ?? 0,
      wish: counts?.wishlist_count ?? 0,
    };
  });

  constructor() {
    const seo = inject(Seo);
    effect(() => {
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

  protected handleLine(profile: Profile): string {
    return [`@${profile.username}`, profile.city].filter(Boolean).join(' · ');
  }

  protected edit(): void {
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
