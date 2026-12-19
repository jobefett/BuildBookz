import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * The logo: a ribbon that hangs from the top of the page with the wordmark on it, linking
 * home. The place it hangs from gives it the offsets; `--logo-word-top` is the wordmark's
 * distance from the ribbon's top, so it can sit level with the menu.
 */
@Component({
  selector: 'bb-logo',
  imports: [RouterLink],
  template: `
    <a routerLink="/" i18n-aria-label="@@logo.label" aria-label="BuildBookz, početna">
      <span class="word" aria-hidden="true"
        ><span><b>Build</b>Bookz</span></span
      >
    </a>
  `,
  styleUrl: './logo.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logo {}
