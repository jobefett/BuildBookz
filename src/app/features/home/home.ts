import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';

/**
 * One paper book on the guest home page's shelf: its face, its side, two bands and its title
 * written along the spine (centred; `shift` moves it left, away from the bookmark).
 */
const paperBook = (x: number, top: number, w: number, title: string, accent = false, shift = 0) => {
  const height = 270 - top;
  const cx = x + w / 2 + 2 - shift;
  const cy = top + height / 2 - 4;
  return {
    x,
    top,
    w,
    title,
    accent,
    side: `${x + w},${top} ${x + w + 14},${top - 8} ${x + w + 14},262 ${x + w},270`,
    bands: [top + 14, top + height - 30],
    cx,
    cy,
    rotate: `rotate(90 ${cx} ${cy})`,
  };
};

/**
 * Home: guests see the invitation with paper books, signed-in readers a welcome. Both get
 * their new content (the wall of covers, the friends' feed) in step 3 of the redesign.
 */
@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly auth = inject(Auth);

  protected readonly paperBooks = [
    paperBook(60, 86, 38, $localize`:@@home.spine.1:Dina`),
    paperBook(112, 96, 34, $localize`:@@home.spine.2:Mali princ`, true),
    paperBook(160, 80, 42, $localize`:@@home.spine.3:Na Drini ćuprija`, false, 3),
    paperBook(216, 104, 30, $localize`:@@home.spine.4:Solaris`),
  ];

  protected readonly firstName = computed(() => {
    const profile = this.auth.profile();
    return profile?.display_name.split(' ')[0] || profile?.username || '';
  });
}
