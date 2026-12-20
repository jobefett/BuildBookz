import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Avatar, type AvatarPerson } from './avatar';

/** A reader in a list (`.bb-people`): picture, name as a link to the profile, and city. */
@Component({
  selector: 'bb-person',
  imports: [RouterLink, Avatar],
  template: `
    @let reader = person();
    <bb-avatar [person]="reader" [size]="40" />
    <span>
      <a [routerLink]="['/u', reader.username]">{{ reader.display_name || reader.username }}</a>
      <small>{{ reader.city || '@' + reader.username }}</small>
    </span>
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 12px;
      min-width: 180px;
    }
    span {
      display: grid;
      min-width: 0;
    }
    a {
      width: fit-content;
      font: 600 18px / 1.25 var(--font-voice);
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    small {
      color: var(--bb-muted);
      font-size: 13.5px;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Person {
  readonly person = input.required<
    AvatarPerson & { username: string | null; city: string | null }
  >();
}
