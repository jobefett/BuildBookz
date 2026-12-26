import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  LOCALE_ID,
  afterNextRender,
  computed,
  inject,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { LucidePlus, LucideSearch, LucideX } from '@lucide/angular';

import { Books, type LookupHit } from '../../core/books/books';
import { editionName, languageName } from '../../core/books/edition-name';
import { Editions, type StoredBook } from '../../core/books/editions';
import type { NamedEdition } from '../../core/books/lookup-function';
import { LookupProblem, lookupProblem, tooManyOf } from '../../core/books/lookup-problem';
import { Shelf } from '../../core/books/shelf';
import { injectLang } from '../../core/i18n/locale';
import { BookCover, type CoverBook } from './book-cover';
import { DialogBook } from './dialog-book';
import { type DescribedEdition, EditionForm } from './edition-form';
import { type EditionRow, coversOf, fits, languagesOf, outsideRows, siteRow } from './edition-rows';
import { Skeleton } from './skeleton';
import { Toasts } from './toast';

export interface EditionDialogData {
  /**
   * own: which edition does the reader have, asked while the book goes on the shelf; look: the
   * same, opened to see every edition; change: which edition their copy is; correct: what they
   * wrote about an edition themselves.
   */
  mode: 'own' | 'look' | 'change' | 'correct';
  /** What was clicked: an entry of the catalogue, or what stands for the book in a search. */
  book: CoverBook;
  /** Its catalogue entry; null for a book nobody has here yet. */
  bookId: string | null;
  /** The search hit the book was found by. */
  hit?: LookupHit | null;
  /** Starts with "Dodaj svoje izdanje" instead of the list. */
  describe?: boolean;
  /** The title the described edition starts with. */
  suggested?: string | null;
}

/** The edition that is on the reader's shelf now, or was corrected. */
export type ShelvedEdition = CoverBook & StoredBook;

const PAGE = 12;

/**
 * A book's editions: those on the site, then all Open Library knows, with a filter by language,
 * publisher, year or ISBN. The reader says which one they have, leaves that for later, or
 * describes an edition nobody has listed. The dialog itself puts the copy on the shelf (or
 * changes its edition), so that a failure is told where the reader can try again.
 */
@Component({
  selector: 'bb-edition-dialog',
  imports: [BookCover, DialogBook, EditionForm, LucidePlus, LucideSearch, LucideX, Skeleton],
  templateUrl: './edition-dialog.html',
  styleUrl: './edition-dialog.css',
  host: { class: 'bb-dialog' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditionDialog {
  protected readonly ref = inject<DialogRef<ShelvedEdition>>(DialogRef);
  protected readonly data = inject<EditionDialogData>(DIALOG_DATA);
  private readonly books = inject(Books);
  private readonly editions = inject(Editions);
  private readonly shelf = inject(Shelf);
  private readonly toasts = inject(Toasts);
  private readonly lang = injectLang();
  private readonly locale = inject(LOCALE_ID);
  private readonly injector = inject(Injector);
  private readonly describeButton = viewChild<ElementRef<HTMLElement>>('describeButton');

  protected readonly correcting = this.data.mode === 'correct';
  protected readonly describing = signal(!!this.data.describe || this.correcting);
  protected readonly text = signal('');
  protected readonly language = signal<string | null>(null);
  protected readonly shown = signal(PAGE);
  /** The key of the edition that is being stored, or 'later' / 'form'. */
  protected readonly busy = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  private readonly storyOf = resource({
    loader: async () => (this.data.bookId ? this.editions.storyOf(this.data.bookId) : null),
  });
  protected readonly story = computed(() => this.storyOf.value() ?? null);
  /** Without a stored edition the search already knows the work. */
  protected readonly work = computed(() => this.data.hit?.work ?? this.story()?.work ?? null);

  protected readonly printedOf = resource({
    params: () => (this.storyOf.isLoading() ? undefined : this.work()),
    loader: async ({ params }) => {
      if (!params) return [];
      const result = await this.editions.printed(params);
      if (!result.ok) throw new LookupProblem(result);
      return result.value;
    },
  });

  private readonly mineOf = resource({
    params: () => this.story()?.id,
    loader: ({ params }) => this.shelf.copies(params),
  });
  /** Editions the reader already has: not to be chosen again. */
  private readonly mine = computed(
    () =>
      new Map(
        (this.mineOf.value() ?? [])
          .filter((copy) => copy.status === 'owned')
          .map((copy) => [copy.edition.id, copy]),
      ),
  );

  protected readonly authors = this.data.book.authors;
  protected readonly firstYear = computed(
    () => this.story()?.first_year ?? this.data.hit?.first_year ?? null,
  );

  private readonly site = computed(() => {
    const rows = (this.story()?.editions ?? []).map(siteRow);
    // the one the reader was looking at comes first
    return rows.sort(
      (a, b) => Number(b.key === this.data.bookId) - Number(a.key === this.data.bookId),
    );
  });
  private readonly outside = computed(() =>
    this.printedOf.hasValue()
      ? outsideRows(
          this.printedOf.value() ?? [],
          this.site(),
          this.authors,
          {
            id: this.data.hit?.id ?? null,
            title: this.data.book.title,
            cover: this.data.book.cover_url,
          },
          this.lang,
        )
      : [],
  );
  private readonly all = computed(() => [...this.site(), ...this.outside()]);
  protected readonly total = computed(() => this.all().length);
  protected readonly languages = computed(() => languagesOf(this.all(), this.lang));

  private readonly wanted = (row: EditionRow) =>
    (!this.language() || row.language === this.language()) &&
    fits(row, this.text(), this.languageOf(row.language));
  protected readonly siteHits = computed(() => this.site().filter(this.wanted));
  protected readonly outsideHits = computed(() => this.outside().filter(this.wanted));
  protected readonly loading = computed(
    () => this.storyOf.isLoading() || this.printedOf.isLoading(),
  );
  protected readonly unavailable = computed(() => this.printedOf.status() === 'error');
  protected readonly tooMany = computed(() => tooManyOf(this.printedOf.error()));

  protected readonly edited = computed(
    () => this.story()?.editions.find(({ id }) => id === this.data.bookId) ?? null,
  );

  /** The covers a described edition may borrow. */
  protected readonly covers = computed(() =>
    coversOf(this.all(), this.correcting ? this.data.bookId : null),
  );

  protected readonly name = editionName;

  protected languageOf(code: string | null): string | null {
    return languageName(code, this.locale);
  }

  /** "Dina · srpski · 640 str. · ISBN 978…"; the title only when it is not the book's. */
  protected about(row: EditionRow): string {
    return [
      row.title === (this.story()?.title ?? this.data.book.title) ? null : row.title,
      this.languageOf(row.language),
      row.pages ? $localize`:@@book.pages:${row.pages}:count: str.` : null,
      row.isbn13 ? `ISBN ${row.isbn13}` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  /** The reader has this edition and said so; one the site picked for them may be confirmed. */
  protected isMine(row: EditionRow): boolean {
    return !!row.stored && !!this.mine().get(row.stored.id)?.edition_chosen;
  }

  /**
   * The copy whose edition is being told: the one the dialog was opened for, or one the reader
   * left for later (choosing its edition must not put a second copy on the shelf).
   */
  private copyToName(): string | null {
    const { mode, bookId } = this.data;
    if (mode === 'change' || mode === 'correct') return bookId;
    return [...this.mine().values()].find((copy) => !copy.edition_chosen)?.edition.id ?? null;
  }

  protected filter(text: string): void {
    this.text.set(text);
    this.shown.set(PAGE);
  }

  protected speak(code: string | null): void {
    this.language.set(code);
    this.shown.set(PAGE);
  }

  protected choose(row: EditionRow): Promise<void> {
    return this.run(row.key, async () => {
      const stored = row.stored ?? (row.record ? await this.store(row.record) : null);
      if (stored) await this.shelve(stored, row.cover, editionName(row));
    });
  }

  /** "Izaberi izdanje kasnije": the book is on the shelf at once, as the edition that was shown. */
  protected later(): Promise<void> {
    return this.run('later', async () => {
      const { book, bookId, hit } = this.data;
      const known = this.site().find((row) => row.key === bookId)?.stored;
      const stored = hit ? await this.store(hit.id) : known;
      if (!stored) {
        if (!hit) this.error.set(FAILED);
        return;
      }
      if (!(await this.shelf.put(stored.id, 'owned'))) {
        this.error.set(FAILED);
        return;
      }
      this.toasts.show(
        $localize`:@@edition.toast.later:„${book.title}:title:“ je na tvojoj polici. Izdanje možeš da izabereš kasnije, na stranici knjige ili u svojoj biblioteci.`,
        6000,
      );
      this.ref.close({ ...book, ...stored });
    });
  }

  protected describe(on: boolean): void {
    this.describing.set(on);
    this.error.set(null);
    if (on) return;
    afterNextRender(() => this.describeButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** The described edition was stored (or corrected). */
  protected described({ stored, cover, name }: DescribedEdition): Promise<void> {
    return this.run('form', async () => {
      if (!this.correcting) return this.shelve(stored, cover, name);
      this.toasts.show($localize`:@@edition.toast.corrected:Podaci o izdanju su ispravljeni.`);
      this.ref.close({ ...cover, ...stored });
    });
  }

  /** "To je moje": the edition the reader was describing is known already. */
  protected known(edition: NamedEdition): Promise<void> {
    return this.run('form', async () => {
      const stored = edition.book_id
        ? await this.entryOf(edition.book_id)
        : edition.id
          ? await this.store(edition.id)
          : null;
      if (!stored) {
        this.error.set(FAILED);
        return;
      }
      const name = editionName({ publisher: edition.publisher, published_year: edition.year });
      const row = this.all().find((r) => r.stored?.id === stored.id || r.record === edition.id);
      const cover = row?.cover ?? {
        ...{ id: stored.id, title: edition.title, authors: this.authors },
        ...{ cover_url: null, cover_c1: null, cover_c2: null },
      };
      await this.shelve(stored, cover, name);
    });
  }

  private async entryOf(bookId: string): Promise<StoredBook | null> {
    const story = await this.editions.storyOf(bookId);
    return story?.editions.find(({ id }) => id === bookId) ?? null;
  }

  /** Stores an Open Library record in the catalogue; null after saying why not. */
  private async store(record: string): Promise<StoredBook | null> {
    const result = await this.books.import(record);
    if (result.ok) return result.value;
    this.error.set(lookupProblem(result, FAILED));
    return null;
  }

  private async shelve(stored: StoredBook, cover: CoverBook, name: string): Promise<void> {
    const copy = this.copyToName();
    const title = cover.title;
    let message = $localize`:@@edition.toast.owned:Na tvojoj polici: ${title}:title:, ${name}:edition:.`;
    if (copy) {
      const result = await this.shelf.changeEdition(copy, stored.id);
      if (result !== 'changed') {
        this.error.set(
          result === 'owned'
            ? $localize`:@@edition.error.owned:To izdanje već imaš na polici, kao poseban primerak.`
            : FAILED,
        );
        return;
      }
      message =
        stored.id === copy
          ? $localize`:@@edition.toast.chosen:Izdanje je izabrano: ${title}:title:, ${name}:edition:.`
          : $localize`:@@edition.toast.changed:Tvoj primerak je sada: ${title}:title:, ${name}:edition:. Stanje i ponuda za razmenu ostaju.`;
    } else if (!(await this.shelf.put(stored.id, 'owned', true))) {
      this.error.set(FAILED);
      return;
    }
    this.toasts.show(message, 5000);
    this.ref.close({ ...cover, ...stored });
  }

  /** One action at a time; the dialog stays until it is done. */
  private async run(key: string, action: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(key);
    this.error.set(null);
    this.ref.disableClose = true;
    try {
      await action();
    } catch {
      this.error.set(FAILED);
    } finally {
      this.ref.disableClose = false;
      this.busy.set(null);
    }
  }
}

const FAILED = $localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`;
