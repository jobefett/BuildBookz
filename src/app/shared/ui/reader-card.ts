import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Avatar, type AvatarPerson } from './avatar';
import { MatchRing } from './match-ring';
import { type MiniBook, MiniShelf } from './mini-shelf';

/**
 * A reader in a list, with their shelf in miniature: name and a small line about them (the
 * content), the shelf, and what can be done (`act`). Used inside `<li>` of a list of cards.
 * `match` puts the ring of "Similar taste" in front.
 */
@Component({
  selector: 'bb-reader-card',
  imports: [RouterLink, Avatar, MatchRing, MiniShelf],
  template: `
    @let reader = person();
    @if (match() !== null) {
      <bb-match-ring [value]="match()!" />
    }
    <div class="who">
      <bb-avatar [person]="reader" [size]="44" />
      <p>
        <a [routerLink]="['/u', reader.username]">{{ reader.display_name || reader.username }}</a>
        <small><ng-content /></small>
      </p>
    </div>
    @if (books().length) {
      <bb-mini-shelf [books]="books()" [label]="label()" />
    } @else {
      <p class="bare" i18n="@@reader.noBooks">Na polici još nema knjiga.</p>
    }
    <div class="act"><ng-content select="[act]" /></div>
  `,
  styleUrl: './reader-card.css',
  host: { '[class.ringed]': 'match() !== null' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderCard {
  readonly person = input.required<AvatarPerson & { username: string }>();
  readonly books = input.required<readonly MiniBook[]>();
  /** The shelf's name for screen readers. */
  readonly label = input.required<string>();
  readonly match = input<number | null>(null);
}
