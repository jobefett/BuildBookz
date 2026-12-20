import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';

import { Avatar, type AvatarPerson } from './avatar';
import { Stars } from './stars';

export interface QuotedReview {
  rating: number;
  body: string | null;
  created_at?: string | null;
  reader: AvatarPerson & { username: string | null };
}

/** A written review as a quote, signed by its reader. Content goes to the end of the signature. */
@Component({
  selector: 'bb-review-quote',
  imports: [DatePipe, RouterLink, Avatar, Stars],
  template: `
    @let item = review();
    <figure>
      <blockquote>{{ item.body }}</blockquote>
      <figcaption>
        <bb-avatar [person]="item.reader" [size]="32" />
        @if (item.reader.username; as username) {
          <a [routerLink]="['/u', username]">{{ item.reader.display_name || username }}</a>
        } @else {
          <b>{{ item.reader.display_name }}</b>
        }
        <bb-stars [value]="item.rating" />
        @if (item.created_at) {
          <time [attr.datetime]="item.created_at">{{ item.created_at | date: 'mediumDate' }}</time>
        }
        <ng-content />
      </figcaption>
    </figure>
  `,
  styles: `
    :host {
      display: block;
    }
    figure {
      position: relative;
      margin: 0;
      padding: 36px 26px 20px;
      border: 1px solid var(--bb-line);
      border-radius: var(--bb-radius-l);
      background: var(--bb-surface);
    }
    figure::before {
      content: '“';
      position: absolute;
      top: 10px;
      left: 22px;
      color: var(--bb-accent-text);
      font: 600 52px/1 var(--font-voice);
      opacity: 0.55;
    }
    blockquote {
      margin: 0;
      font: 400 19px / 1.55 var(--font-voice);
      overflow-wrap: break-word;
      text-wrap: pretty;
      white-space: pre-line;
    }
    figcaption {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 10px;
      margin-top: 18px;
      font-size: 14px;
    }
    a {
      font-weight: 600;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    time {
      color: var(--bb-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewQuote {
  readonly review = input.required<QuotedReview>();
}
