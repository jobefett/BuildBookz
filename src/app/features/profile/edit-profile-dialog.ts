import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { DialogRef } from '@angular/cdk/dialog';
import { LucideX } from '@lucide/angular';

import { Auth, type Profile } from '../../core/auth/auth';
import { Profiles } from '../../core/profiles/profiles';
import { profileSchema } from '../../core/validation/schemas';
import { Avatar } from '../../shared/ui/avatar';
import { Toasts } from '../../shared/ui/toast';
import { errorOf, zodValidator } from '../../shared/forms/zod-validator';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Edit the signed-in reader's name, city, bio and picture. Closes with the saved profile. */
@Component({
  selector: 'app-edit-profile-dialog',
  imports: [ReactiveFormsModule, Avatar, LucideX],
  templateUrl: './edit-profile-dialog.html',
  host: { class: 'bb-dialog block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditProfileDialog {
  private readonly ref = inject<DialogRef<Profile>>(DialogRef);
  private readonly profiles = inject(Profiles);
  private readonly toasts = inject(Toasts);
  protected readonly auth = inject(Auth);

  protected readonly errorOf = errorOf;
  protected readonly saving = signal(false);
  protected readonly uploading = signal(false);
  protected readonly error = signal<'save' | 'image' | 'tooLarge' | null>(null);
  /** Set once the picture changed, so closing returns the newest profile. */
  private latest: Profile | null = null;

  private readonly current = this.auth.profile();
  protected readonly form = inject(NonNullableFormBuilder).group({
    display_name: [
      this.current?.display_name ?? '',
      zodValidator(profileSchema.shape.display_name),
    ],
    city: [this.current?.city ?? '', zodValidator(profileSchema.shape.city)],
    bio: [this.current?.bio ?? '', zodValidator(profileSchema.shape.bio)],
  });

  protected async pickImage(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set(null);
    if (!file.type.startsWith('image/')) {
      this.error.set('image');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      this.error.set('tooLarge');
      return;
    }
    this.uploading.set(true);
    const result = await this.profiles.uploadAvatar(file);
    this.uploading.set(false);
    if (result.ok) this.latest = result.profile;
    else this.error.set('image');
  }

  protected async removeImage(): Promise<void> {
    this.uploading.set(true);
    const result = await this.profiles.removeAvatar();
    this.uploading.set(false);
    if (result.ok) this.latest = result.profile;
    else this.error.set('save');
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    const parsed = profileSchema.safeParse(this.form.getRawValue());
    if (!parsed.success || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);
    const result = await this.profiles.saveDetails(parsed.data);
    this.saving.set(false);
    if (!result.ok) {
      this.error.set('save');
      return;
    }
    this.toasts.show($localize`:@@profile.saved:Profil je sačuvan.`);
    this.ref.close(result.profile);
  }

  protected close(): void {
    this.ref.close(this.latest ?? undefined);
  }
}
