import {
  ChangeDetectionStrategy,
  Component,
  RESPONSE_INIT,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth, type Profile } from '../../core/auth/auth';
import { Profiles } from '../../core/profiles/profiles';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { BookRow } from '../../shared/ui/book-row';
import { Stars } from '../../shared/ui/stars';
import { EditProfileDialog } from './edit-profile-dialog';
import { ProfileData } from './profile-data';

type Tab = 'books' | 'reviews';

/** A reader's public profile: who they are, their shelf and their reviews. */
@Component({
  selector: 'app-profile-page',
  imports: [RouterLink, Avatar, BookCover, BookRow, Stars],
  templateUrl: './profile-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  private readonly profiles = inject(Profiles);
  private readonly data = inject(ProfileData);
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
      return { profile, shelf: await this.data.shelf(profile.id) };
    },
  });

  /** The profile as loaded, replaced by the saved one after editing. */
  protected readonly profile = linkedSignal<Profile | null>(
    () => this.loaded.value()?.profile ?? null,
  );
  protected readonly shelf = computed(() => this.loaded.value()?.shelf ?? null);
  protected readonly notFound = computed(
    () => this.loaded.hasValue() && this.loaded.value() === null,
  );
  protected readonly isMe = computed(() => {
    const profile = this.profile();
    return !!profile && profile.id === this.auth.user()?.id;
  });

  protected readonly counts = computed(() => {
    const shelf = this.shelf();
    return {
      owned: shelf?.entries.filter((e) => e.status === 'owned').length ?? 0,
      read: shelf?.entries.filter((e) => e.read).length ?? 0,
      reviews: shelf?.reviews.length ?? 0,
      books: shelf?.entries.length ?? 0,
    };
  });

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
