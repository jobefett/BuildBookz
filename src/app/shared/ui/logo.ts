import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The BuildBookz wordmark with the bookmark sign; links to the home page. */
@Component({
  selector: 'bb-logo',
  imports: [RouterLink],
  template: `
    <a
      routerLink="/"
      class="group inline-flex items-center gap-2 text-[21px] tracking-[-0.01em] text-ink no-underline"
      i18n-aria-label="@@logo.label"
      aria-label="BuildBookz, početna"
    >
      <svg
        class="h-5 w-3.5 text-accent transition-transform duration-300 group-hover:translate-y-[3px]"
        viewBox="0 0 14 20"
        fill="currentColor"
        aria-hidden="true"
      >
        <path d="M0 1a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v19l-7-5-7 5z" />
      </svg>
      <span><b class="font-bold">Build</b>Bookz</span>
    </a>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logo {}
