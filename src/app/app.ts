import { ChangeDetectionStrategy, Component, CSP_NONCE, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // The SSR critical CSS inliner reads the nonce for its loader script from this attribute.
  host: { '[attr.ngCspNonce]': 'nonce' },
})
export class App {
  protected readonly nonce = inject(CSP_NONCE, { optional: true });
}
