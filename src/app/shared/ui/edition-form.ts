import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  LOCALE_ID,
  type OnInit,
  afterNextRender,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { distinctUntilChanged, map } from 'rxjs';

import { editionName, languageName } from '../../core/books/edition-name';
import {
  type EditionDescription,
  type EditionRef,
  Editions,
  type SiteEdition,
  type StoredBook,
} from '../../core/books/editions';
import { genreLabel } from '../../core/books/genres';
import { toIsbn13 } from '../../core/books/isbn';
import type { NamedEdition } from '../../core/books/lookup-function';
import { lookupProblem } from '../../core/books/lookup-problem';
import { injectLang } from '../../core/i18n/locale';
import { editionSchema } from '../../core/validation/schemas';
import { errorOf, zodValidator } from '../forms/zod-validator';
import { BookCover, type CoverBook, mediumCover } from './book-cover';
import type { Drawn } from './book-drawing';
import type { CoverChoice } from './edition-rows';

export interface DescribedEdition {
  stored: StoredBook;
  cover: CoverBook;
  /** "Laguna, 2020" */
  name: string;
}

/** What the site already knows about the described edition. */
type Known =
  | { kind: 'new' }
  /** An edition of the same book: the reader may take it. */
  | { kind: 'same'; edition: NamedEdition }
  | { kind: 'other'; edition: NamedEdition };

/** The languages of this region's bookshops; an edition in another one says "drugi jezik". */
/** How many covers to borrow are shown at first. */
const COVERS = 11;
/** The cover an edition borrowed before stays. */
const KEPT = 'kept';

const LANGUAGES = ['sr', 'hr', 'bs', 'cnr', 'sl', 'mk', 'en', 'de', 'fr', 'it', 'es', 'ru', 'hu'];

/**
 * An edition no source has, described by the reader who holds it; always of a book that was
 * found, which gives it the author, genres and first year. A typed ISBN is checked at once: the
 * edition may be known after all, or belong to another book. The same form corrects an edition
 * the reader described before.
 */
@Component({
  selector: 'bb-edition-form',
  imports: [BookCover, ReactiveFormsModule],
  templateUrl: './edition-form.html',
  styleUrl: './edition-form.css',
  host: { class: 'block' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditionForm implements OnInit {
  private readonly editions = inject(Editions);
  private readonly lang = injectLang();
  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly authors = input.required<string[]>();
  readonly genres = input.required<string[]>();
  readonly firstYear = input.required<number | null>();
  /** The title the reader searched by, when no edition carries it. */
  readonly suggested = input('');
  /** An edition of the book, stored or found outside. */
  readonly base = input.required<EditionRef>();
  readonly work = input.required<string | null>();
  /** The edition to correct, or null for a new one. */
  readonly edited = input<SiteEdition | null>(null);
  /** Covers of the book's other editions, one of which this edition may borrow. */
  readonly covers = input<CoverChoice[]>([]);
  /** What went wrong after the edition was stored. */
  readonly error = input<string | null>(null);

  readonly saved = output<DescribedEdition>();
  /** "To je moje": the reader has an edition that is known already. */
  readonly known = output<NamedEdition>();

  protected readonly form = inject(NonNullableFormBuilder).group({
    isbn: ['', zodValidator(editionSchema.shape.isbn)],
    title: ['', zodValidator(editionSchema.shape.title)],
    publisher: ['', zodValidator(editionSchema.shape.publisher)],
    year: ['', zodValidator(editionSchema.shape.year)],
    language: [this.lang as string],
    pages: ['', zodValidator(editionSchema.shape.pages)],
    /** The address of a cover to borrow, KEPT, or nothing. */
    cover: [''],
  });
  private readonly typed = toSignal(this.form.valueChanges, {
    initialValue: this.form.value,
  });

  protected readonly errorOf = errorOf;
  protected readonly busy = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly found = signal<Known | null>(null);

  protected readonly languages = computed(() => {
    const own = this.edited()?.language;
    const codes = own && !LANGUAGES.includes(own) ? [own, ...LANGUAGES] : LANGUAGES;
    return codes.map((code) => ({ code, name: languageName(code, this.locale) ?? code }));
  });
  protected readonly genreNames = computed(() =>
    this.genres()
      .map((genre) => genreLabel(genre).toLocaleLowerCase(this.locale))
      .join(', '),
  );
  /** The cover a corrected edition borrowed before. */
  protected readonly kept = computed(() => {
    const { cover, cut } = (this.edited()?.drawn ?? {}) as Drawn;
    return cut && cover ? cover : null;
  });
  protected readonly allCovers = signal(false);
  protected readonly offered = computed(() => {
    const others = this.covers().filter(({ url }) => url !== this.kept());
    return this.allCovers() ? others : others.slice(0, COVERS);
  });
  protected readonly hiddenCovers = computed(
    () => this.covers().length - Number(!!this.kept()) - this.offered().length,
  );
  /** Nothing to borrow for an edition with a picture of its own. */
  protected readonly borrows = computed(
    () => !this.edited()?.cover_url && (this.covers().length > 0 || !!this.kept()),
  );
  protected readonly thumb = mediumCover;

  private readonly borrowed = computed(() =>
    this.covers().find(({ url }) => url === this.typed().cover),
  );
  /** The cover as the site is going to draw it: with a borrowed picture, or in its shade. */
  protected readonly cover = computed<CoverBook>(() => {
    const edited = this.edited();
    const { title, publisher, year, cover } = this.typed();
    const from = this.borrowed();
    const cut = !!from || (cover === KEPT && !!this.kept());
    const shade = this.covers()[0];
    const colors = from ?? (cut ? edited : null) ?? shade ?? edited;
    const drawn: Drawn = {
      publisher: publisher?.trim() || null,
      year: /^\d{4}$/.test(year?.trim() ?? '') ? Number(year) : null,
      genres: this.genres(),
      cover: from?.url ?? (cut ? this.kept() : (shade?.url ?? null)),
      cut,
    };
    return {
      id: edited?.id ?? 'described',
      title: title?.trim() || edited?.title || this.suggested() || '…',
      authors: this.authors(),
      cover_url: edited?.cover_url ?? null,
      cover_c1: colors?.cover_c1 ?? null,
      cover_c2: colors?.cover_c2 ?? null,
      drawn,
    };
  });

  constructor() {
    this.form.controls.isbn.valueChanges
      .pipe(map(toIsbn13), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe((isbn) => void this.check(isbn));
    afterNextRender(() => {
      const first = this.edited() ? '#edition-title-field' : '#edition-isbn';
      this.host.querySelector<HTMLElement>(first)?.focus();
    });
  }

  ngOnInit(): void {
    const edited = this.edited();
    this.form.patchValue(
      edited
        ? {
            isbn: edited.isbn13 ?? '',
            title: edited.title,
            publisher: edited.publisher ?? '',
            year: String(edited.published_year ?? ''),
            language: edited.language ?? '',
            pages: String(edited.pages ?? ''),
            cover: this.kept() ? KEPT : '',
          }
        : { title: this.suggested() },
    );
  }

  protected name(edition: NamedEdition): string {
    return `${edition.title}, ${editionName({ publisher: edition.publisher, published_year: edition.year })}`;
  }

  /** Asks whose the typed ISBN is; a slow answer about an earlier one is dropped. */
  private async check(isbn: string | null): Promise<void> {
    this.found.set(null);
    if (!isbn || isbn === this.edited()?.isbn13) return;
    const base = this.base();
    const answer = await this.editions.whoseIsbn(isbn, {
      book: 'book' in base ? base.book : null,
      work: this.work(),
    });
    if (toIsbn13(this.form.controls.isbn.value) !== isbn || !answer.ok) return;
    const { match, edition } = answer.value;
    this.found.set(match === 'none' || !edition ? { kind: 'new' } : { kind: match, edition });
  }

  /** What to tell the server about the borrowed cover; nothing when it stays as it was. */
  private coverOf(): EditionRef | null | undefined {
    const chosen = this.form.controls.cover.value;
    if (chosen === KEPT) return undefined;
    return this.borrowed()?.of ?? (this.kept() ? null : undefined);
  }

  protected async save(): Promise<void> {
    this.form.markAllAsTouched();
    const parsed = editionSchema.safeParse(this.form.getRawValue());
    if (!parsed.success) {
      const field = String(parsed.error.issues[0]?.path[0] ?? 'title');
      this.host.querySelector<HTMLElement>(`[formControlName="${field}"]`)?.focus();
      return;
    }
    if (this.busy() || this.found()?.kind === 'other') return;

    const { title, publisher, year, language, pages, isbn } = parsed.data;
    const edition: EditionDescription = {
      title,
      publisher: publisher || null,
      year: year ? Number(year) : null,
      language: language || null,
      pages: pages ? Number(pages) : null,
      isbn: toIsbn13(isbn),
      cover_of: this.coverOf(),
    };
    this.busy.set(true);
    this.failure.set(null);
    const edited = this.edited();
    const result = await (
      edited
        ? this.editions.correct(edited.id, edition)
        : this.editions.describe(this.base(), edition)
    ).catch(() => null);
    this.busy.set(false);

    if (result?.ok) {
      const name = editionName({ publisher: edition.publisher, published_year: edition.year });
      this.saved.emit({ stored: result.value, cover: { ...this.cover(), title }, name });
    } else if (result?.edition && (result.code === 'exists' || result.code === 'other_book')) {
      this.found.set({
        kind: result.code === 'exists' ? 'same' : 'other',
        edition: result.edition,
      });
    } else {
      this.failure.set(
        result?.code === 'not_yours'
          ? $localize`:@@edition.error.shared:Ovo izdanje sada ima još neko, pa podatke više ne možeš da menjaš.`
          : lookupProblem(
              result ?? { code: 'failed' },
              $localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`,
            ),
      );
    }
  }
}
