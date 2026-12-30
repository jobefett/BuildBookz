import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { Router, RouterLink } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { tooManyText } from '../../core/data/too-many-text';
import {
  type ReportReason,
  type ReportResult,
  type ReportTarget,
  Reports,
} from '../../core/reports/reports';
import { REPORT_NOTE_MAX, reportNoteSchema } from '../../core/validation/schemas';
import { type Choice, ChoiceCards } from './choice-cards';

const REASONS: Record<ReportTarget['kind'], readonly ReportReason[]> = {
  review: ['insult', 'threat', 'spam', 'personal', 'other'],
  profile: ['insult', 'spam', 'picture', 'fake', 'personal', 'other'],
  message: ['insult', 'threat', 'spam', 'personal', 'other'],
  edition: ['wrong', 'cover', 'other'],
};

/**
 * "Prijavi recenziju / profil / poruku / izdanje": what is wrong, and optionally a few words.
 * Guests are told how to do it. Closes with true when the reader wants to block the author too.
 */
@Component({
  selector: 'bb-report-dialog',
  imports: [ChoiceCards, RouterLink],
  template: `
    @if (!auth.signedIn()) {
      <h2 id="report-title" i18n="@@report.guest.title">Prijavi neprikladan sadržaj</h2>
      <p class="mt-3" i18n="@@report.guest.text">
        Uđi na svoj nalog i prijavi sadržaj odavde. Ako nemaš nalog, piši na
        <a class="bb-link" href="mailto:contact@buildbookz.com">contact&#64;buildbookz.com</a>
        i pošalji adresu stranice.
      </p>
      <div class="acts">
        <button type="button" class="bb-btn bb-btn-ghost" (click)="ref.close()">
          <ng-container i18n="@@dialog.close">Zatvori</ng-container>
        </button>
        <a
          class="bb-btn bb-btn-primary"
          routerLink="/login"
          [queryParams]="{ next: here }"
          (click)="ref.close()"
          i18n="@@report.guest.signIn"
          >Uđi na nalog</a
        >
      </div>
    } @else if (sent()) {
      <h2 id="report-title" tabindex="-1" i18n="@@report.sent.title">Hvala, prijava je poslata</h2>
      <p class="mt-3" i18n="@@report.sent.text">
        Pogledaćemo je i javiti ti mejlom šta je odlučeno. Do tada sadržaj ostaje na sajtu.
      </p>
      @if (author; as who) {
        <p class="note" i18n="@@report.sent.block">
          {{ who.name }} ne saznaje od koga je prijava. Ako ne želiš više poruke i zahteve sa tog
          naloga, možeš i da ga blokiraš.
        </p>
      }
      <div class="acts">
        @if (author) {
          <button type="button" class="bb-btn" (click)="ref.close(true)" i18n="@@block.block">
            Blokiraj
          </button>
        }
        <button type="button" class="bb-btn bb-btn-primary" (click)="ref.close()">
          <ng-container i18n="@@report.sent.done">Gotovo</ng-container>
        </button>
      </div>
    } @else {
      <h2 id="report-title">{{ title }}</h2>
      <div class="what">
        <p>{{ target.text }}</p>
        <small>{{ where }}</small>
      </div>
      <form (submit)="$event.preventDefault(); send()" novalidate>
        <bb-choice-cards
          class="mt-5"
          name="report"
          [legend]="legend"
          [options]="reasons"
          [(value)]="reason"
          [error]="tried() && !reason() ? missing : null"
        />
        <label class="bb-field">
          <span>{{ reason() === 'other' ? explain : add }}</span>
          <textarea
            id="report-note"
            rows="2"
            [attr.maxlength]="max"
            [value]="note()"
            (input)="note.set($any($event.target).value)"
            [attr.aria-invalid]="!!noteError()"
            aria-describedby="report-note-error"
          ></textarea>
          @if (noteError(); as message) {
            <small id="report-note-error" class="bb-error" role="alert">{{ message }}</small>
          }
        </label>
        <p class="note">
          <ng-container i18n="@@report.who">Prijavu čita samo vlasnik sajta.</ng-container>
          @if (target.kind === 'message') {
            &ngsp;<ng-container i18n="@@report.who.message"
              >Uz nju šaljemo tekst ove poruke, a ostatak razgovora ne.</ng-container
            >
          }
          @if (author; as who) {
            &ngsp;<ng-container i18n="@@report.who.author"
              >{{ who.name }} ne saznaje od koga je.</ng-container
            >
          }
        </p>
        @if (problem(); as message) {
          <p class="bb-notice" data-tone="error" role="alert">{{ message }}</p>
        }
        <div class="acts">
          <button type="button" class="bb-btn bb-btn-ghost" (click)="ref.close()">
            <ng-container i18n="@@dialog.cancel">Otkaži</ng-container>
          </button>
          <button
            type="submit"
            class="bb-btn bb-btn-primary"
            [disabled]="busy()"
            i18n="@@report.send"
          >
            Pošalji prijavu
          </button>
        </div>
      </form>
    }
  `,
  styles: `
    h2 {
      font-size: 25px;
      line-height: 1.2;
      letter-spacing: -0.018em;
      outline: none;
    }
    .what {
      margin-top: 14px;
      padding: 12px 16px;
      border-left: 3px solid var(--bb-line-2);
      background: var(--bb-surface-2);
      font-size: 14.5px;
      line-height: 1.5;
    }
    .what p {
      display: -webkit-box;
      overflow: hidden;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 4;
      white-space: pre-line;
    }
    .what small {
      display: block;
      margin-top: 4px;
      color: var(--bb-muted);
    }
    .note {
      margin-top: 16px;
      color: var(--bb-muted);
      font-size: 14px;
      line-height: 1.5;
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 10px;
      margin-top: 24px;
    }
  `,
  host: { class: 'bb-dialog block w-full max-w-[480px]' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportDialog {
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  protected readonly target = inject<ReportTarget>(DIALOG_DATA);
  protected readonly auth = inject(Auth);
  private readonly reports = inject(Reports);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Back to the page after signing in. */
  protected readonly here = inject(Router).url;

  protected readonly author = this.target.kind === 'edition' ? null : this.target.author;
  protected readonly title = titleOf(this.target);
  protected readonly where = whereOf(this.target);
  protected readonly max = REPORT_NOTE_MAX;
  protected readonly legend = $localize`:@@report.legend:Šta nije u redu?`;
  protected readonly missing = $localize`:@@report.missing:Izaberi šta nije u redu.`;
  protected readonly add = $localize`:@@report.note:Dodaj objašnjenje (opciono)`;
  protected readonly explain = $localize`:@@report.note.other:Objasni ukratko`;
  protected readonly reasons: Choice<ReportReason>[] = REASONS[this.target.kind].map((value) => ({
    value,
    label: labelOf(value),
  }));

  protected readonly reason = signal<ReportReason | null>(null);
  protected readonly note = signal('');
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);
  protected readonly sent = signal(false);
  protected readonly problem = signal('');

  protected readonly noteError = computed(() => {
    if (!this.tried() || !this.reason()) return null;
    const parsed = reportNoteSchema(this.reason() === 'other').safeParse(this.note());
    return parsed.success ? null : (parsed.error.issues[0]?.message ?? null);
  });

  protected async send(): Promise<void> {
    this.tried.set(true);
    const reason = this.reason();
    if (this.busy()) return;
    if (!reason) return this.focus('input');
    if (this.noteError()) return this.focus('textarea');
    this.busy.set(true);
    this.problem.set('');
    const result = await this.reports
      .send(this.target, reason, this.note().trim())
      .catch((): ReportResult => ({ ok: false, code: 'failed' }));
    this.busy.set(false);
    if (result.ok) {
      this.sent.set(true);
      this.focus('h2');
    } else this.problem.set(problemOf(result));
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), {
      injector: this.injector,
    });
  }
}

function titleOf(target: ReportTarget): string {
  switch (target.kind) {
    case 'review':
      return $localize`:@@report.review:Prijavi recenziju`;
    case 'profile':
      return $localize`:@@report.profile:Prijavi profil`;
    case 'message':
      return $localize`:@@report.message:Prijavi poruku`;
    case 'edition':
      return $localize`:@@report.edition:Prijavi izdanje`;
  }
}

function whereOf(target: ReportTarget): string {
  switch (target.kind) {
    case 'review':
      return $localize`:@@report.where.review:${target.author.name}:name: · recenzija, „${target.book.title}:title:“`;
    case 'profile':
      return $localize`:@@report.where.profile:${target.author.name}:name: · profil`;
    case 'message':
      return $localize`:@@report.where.message:${target.author.name}:name: · poruka`;
    case 'edition':
      return $localize`:@@report.where.edition:Izdanje`;
  }
}

function labelOf(reason: ReportReason): string {
  switch (reason) {
    case 'insult':
      return $localize`:@@report.reason.insult:Uvrede ili uznemiravanje`;
    case 'threat':
      return $localize`:@@report.reason.threat:Pretnje ili govor mržnje`;
    case 'spam':
      return $localize`:@@report.reason.spam:Reklama ili prevara`;
    case 'personal':
      return $localize`:@@report.reason.personal:Tuđi lični podaci`;
    case 'picture':
      return $localize`:@@report.reason.picture:Neprikladna slika`;
    case 'fake':
      return $localize`:@@report.reason.fake:Lažno predstavljanje`;
    case 'wrong':
      return $localize`:@@report.reason.wrong:Netačni podaci o izdanju`;
    case 'cover':
      return $localize`:@@report.reason.cover:Pogrešna ili neprikladna slika korice`;
    case 'other':
      return $localize`:@@report.reason.other:Nešto drugo`;
  }
}

function problemOf(result: Exclude<ReportResult, { ok: true }>): string {
  switch (result.code) {
    case 'too_many':
      return tooManyText(result.wait ?? 0);
    case 'not_there':
      return $localize`:@@report.notThere:Ovaj sadržaj više nije na sajtu.`;
    case 'failed':
      return $localize`:@@report.failed:Prijava nije poslata. Pokušaj ponovo.`;
  }
}
