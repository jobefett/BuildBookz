import { Injectable, inject } from '@angular/core';

import { Auth, type Profile } from '../auth/auth';
import { Supabase } from '../supabase/supabase';
import type { ProfileForm } from '../validation/schemas';

export type SaveResult = { ok: true; profile: Profile } | { ok: false; code: 'taken' | 'failed' };

const AVATAR_BUCKET = 'avatars';
const AVATAR_SIZE = 256;

/** Reading and writing reader profiles (writes only ever touch the signed-in reader's row). */
@Injectable({ providedIn: 'root' })
export class Profiles {
  private readonly supabase = inject(Supabase);
  private readonly auth = inject(Auth);

  async byUsername(username: string): Promise<Profile | null> {
    if (!this.supabase.client) return null;
    return this.supabase.cached(`profile.${username}`, async () => {
      const { data } = await this.supabase.db
        .from('profiles')
        .select('*')
        .eq('username', username)
        .maybeSingle();
      return data;
    });
  }

  async usernameTaken(username: string): Promise<boolean> {
    const { count } = await this.supabase.db
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('username', username);
    return (count ?? 0) > 0;
  }

  async setUsername(username: string): Promise<SaveResult> {
    return this.update({ username });
  }

  async saveDetails(form: ProfileForm): Promise<SaveResult> {
    return this.update({
      display_name: form.display_name,
      city: form.city || null,
      bio: form.bio || null,
    });
  }

  /**
   * Shrinks the picture to a 256 px square WebP in the browser, uploads it to the reader's
   * own folder, points the profile to it and removes the previous picture.
   */
  async uploadAvatar(file: File): Promise<SaveResult> {
    const user = this.auth.user();
    if (!user) return { ok: false, code: 'failed' };
    const image = await squareWebp(file, AVATAR_SIZE);
    if (!image) return { ok: false, code: 'failed' };

    const path = `${user.id}/${Date.now()}.webp`;
    const storage = this.supabase.db.storage.from(AVATAR_BUCKET);
    const { error } = await storage.upload(path, image, {
      contentType: 'image/webp',
      cacheControl: '31536000',
    });
    if (error) return { ok: false, code: 'failed' };

    const previous = this.auth.profile()?.avatar_url ?? null;
    const result = await this.update({ avatar_url: this.supabase.publicUrl(AVATAR_BUCKET, path) });
    if (!result.ok) {
      await storage.remove([path]);
      return result;
    }
    const previousPath = previous?.split(`/object/public/${AVATAR_BUCKET}/`)[1];
    if (previousPath?.startsWith(`${user.id}/`)) await storage.remove([previousPath]);
    return result;
  }

  async removeAvatar(): Promise<SaveResult> {
    const user = this.auth.user();
    const previous = this.auth.profile()?.avatar_url;
    const result = await this.update({ avatar_url: null });
    const previousPath = previous?.split(`/object/public/${AVATAR_BUCKET}/`)[1];
    if (result.ok && user && previousPath?.startsWith(`${user.id}/`)) {
      await this.supabase.db.storage.from(AVATAR_BUCKET).remove([previousPath]);
    }
    return result;
  }

  private async update(
    changes: Partial<Pick<Profile, 'username' | 'display_name' | 'city' | 'bio' | 'avatar_url'>>,
  ): Promise<SaveResult> {
    const user = this.auth.user();
    if (!user) return { ok: false, code: 'failed' };
    const { data, error } = await this.supabase.db
      .from('profiles')
      .update(changes)
      .eq('id', user.id)
      .select('*')
      .single();
    if (error) return { ok: false, code: error.code === '23505' ? 'taken' : 'failed' };
    this.auth.setProfile(data);
    return { ok: true, profile: data };
  }
}

/** Center-crops an image to a square and encodes it as WebP; null when it cannot be read. */
async function squareWebp(file: File, size: number): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(file);
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
    bitmap.close();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.85));
  } catch {
    return null;
  }
}
