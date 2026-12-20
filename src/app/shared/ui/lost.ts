import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Width, height and the two colours of every book on the drawn shelf; the gap comes after four. */
const BOOKS = [
  [46, 206, '#1f3a5f', '#e8c37a'],
  [34, 188, '#b5512e', '#f3e3c8'],
  [54, 222, '#2f4a3c', '#d8b25e'],
  [40, 196, '#e6dcc6', '#8c3b2a'],
  [58, 212, '#5b2b3a', '#e2b8a0'],
  [36, 192, '#3d6f8e', '#f2ead7'],
] as const;

/**
 * Something that is not there (a page, a book, a reader): the words, and a shelf with an empty
 * place on it and the next book leaning over the gap. `mark` is written in the empty place.
 */
@Component({
  selector: 'bb-lost',
  template: `
    <div class="words"><ng-content /></div>
    <div class="plank" aria-hidden="true">
      @for (book of books; track $index) {
        @if ($index === 4) {
          <span class="gap" [class.upright]="mark().length < 2">{{ mark() }}</span>
        }
        <i
          [class.leans]="$index === 4"
          [style.width.px]="book[0]"
          [style.height.px]="book[1]"
          [style.--c1]="book[2]"
          [style.--c2]="book[3]"
        ></i>
      }
    </div>
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
      align-items: center;
      gap: 40px 60px;
      min-height: min(56vh, 560px);
    }
    .plank {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 270px;
      padding: 0 16px 17px;
      background:
        linear-gradient(var(--bb-ledge-top), var(--bb-ledge-top)) 0 calc(100% - 15px) / 100% 2px
          no-repeat,
        linear-gradient(var(--bb-ledge), var(--bb-ledge-front)) 0 100% / 100% 15px no-repeat;
      overflow: hidden;
    }
    i {
      flex: 0 1 auto;
      min-width: 0;
      border-radius: 3px 3px 1px 1px;
      background:
        linear-gradient(
          90deg,
          rgb(0 0 0 / 0.3),
          transparent 14%,
          rgb(255 255 255 / 0.16) 38%,
          transparent 64%,
          rgb(0 0 0 / 0.24)
        ),
        linear-gradient(var(--c2), var(--c2)) 0 14px / 100% 3px no-repeat,
        linear-gradient(var(--c2), var(--c2)) 0 calc(100% - 40px) / 100% 3px no-repeat,
        var(--c1);
    }
    .gap {
      display: grid;
      flex: none;
      place-items: center;
      width: 56px;
      height: 204px;
      margin: 0 3px;
      border: 1.5px dashed var(--bb-line-2);
      border-bottom: 0;
      color: var(--bb-muted);
      font: 600 22px var(--font-voice);
      writing-mode: vertical-rl;
    }
    .upright {
      font-size: 34px;
      writing-mode: initial;
    }
    .leans {
      margin-left: 44px;
      rotate: -11deg;
      transform-origin: 0 100%;
      animation: bb-lean 0.9s 0.35s var(--bb-ease-spring) backwards;
    }
    @keyframes bb-lean {
      from {
        rotate: 0deg;
      }
    }
    @media (max-width: 860px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .leans {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Lost {
  readonly mark = input('');
  protected readonly books = BOOKS;
}
