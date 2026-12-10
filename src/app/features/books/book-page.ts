import {
  ChangeDetectionStrategy,
  Component,
  RESPONSE_INIT,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import { Dialog } from '@angular/cdk/dialog';

import { Auth } from '../../core/auth/auth';
import { type Book, Books } from '../../core/books/books';
import { genreLabel } from '../../core/books/genres';
import { type MyEntry, Shelf, type ShelfChange, type ShelfStatus } from '../../core/books/shelf';
import { Avatar } from '../../shared/ui/avatar';
import { BookCover } from '../../shared/ui/book-cover';
import { ConfirmDialog, type ConfirmData } from '../../shared/ui/confirm-dialog';
import { Stars } from '../../shared/ui/stars';
import { Toasts } from '../../shared/ui/toast';

type Tab = 'reviews' | 'owners';

/**
 * One book: what it is, how readers rate it, who owns it, and the signed-in reader's own
 * copy (add as owned or wished, mark as read, offer for trade, remove).
 */
@Component({
  selector: 'app-book-page',
  imports: [RouterLink, DecimalPipe, Avatar, BookCover, Stars],
  templateUrl: './book-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookPage {
  private readonly books = inject(Books);
  private readonly shelf = inject(Shelf);
  private readonly toasts = inject(Toasts);
  private readonly dialog = inject(Dialog);
  private readonly router = inject(Router);
  private readonly response = inject(RESPONSE_INIT, { optional: true });
  protected readonly auth = inject(Auth);

  /** Route parameter. */
  readonly slug = input.required<string>();

  protected readonly tab = signal<Tab>('reviews');
  protected readonly busy = signal(false);
  protected readonly genreLabel = genreLabel;
  protected readonly addOwnedLabel = $localize`:@@book.addOwned:+ Dodaj na policu`;
  protected readonly addWishLabel = $localize`:@@book.addWish:Želim je`;

  private readonly loaded = resource({
    params: () => ({ slug: this.slug() }),
    loader: async ({ params }) => {
      const page = await this.books.page(params.slug);
      if (!page) {
        if (this.response) this.response.status = 404;
        return null;
      }
      return page;
    },
  });

  /**
   * The reader's own copy; loaded again only when the book or the user changes (a string
   * key, so refreshing the page data after a shelf action does not reload it).
   */
  private readonly mine = resource({
    params: () => {
      const bookId = this.page()?.book.id;
      return bookId ? `${bookId}|${this.auth.user()?.id ?? ''}` : undefined;
    },
    loader: ({ params }) => this.shelf.entry(params.split('|')[0]),
  });

  protected readonly page = computed(() => this.loaded.value() ?? null);
  protected readonly notFound = computed(
    () => this.loaded.hasValue() && this.loaded.value() === null,
  );
  protected readonly entry = linkedSignal<MyEntry | null>(() => this.mine.value() ?? null);
  protected readonly loginLink = computed(() => ({ next: `/books/${this.slug()}` }));

  constructor() {
    const title = inject(Title);
    effect(() => {
      const book = this.page()?.book;
      if (book) title.setTitle(`${book.title} · BuildBookz`);
    });
  }

  protected meta(book: Book): string {
    const pages = book.pages ? $localize`:@@book.pages:${book.pages}:count: str.` : null;
    const isbn = book.isbn13 ? `ISBN ${book.isbn13}` : null;
    return [book.published_year, book.publisher, pages, isbn].filter(Boolean).join(' · ');
  }

  protected async add(book: Book, status: ShelfStatus): Promise<void> {
    await this.run(async () => {
      const entry = await this.shelf.add(book.id, status);
      if (!entry) return false;
      this.entry.set(entry);
      this.toasts.show(
        status === 'owned'
          ? $localize`:@@book.toast.owned:„${book.title}:title:“ je na tvojoj polici`
          : $localize`:@@book.toast.wished:Dodato na listu želja`,
      );
      return true;
    });
  }

  protected async change(book: Book, change: ShelfChange, message: string): Promise<void> {
    await this.run(async () => {
      const entry = await this.shelf.update(book.id, change);
      if (!entry) return false;
      this.entry.set(entry);
      this.toasts.show(message);
      return true;
    });
  }

  protected toggleRead(book: Book, entry: MyEntry): Promise<void> {
    return this.change(
      book,
      { read: !entry.read },
      entry.read
        ? $localize`:@@book.toast.unread:Označeno kao nepročitano`
        : $localize`:@@book.toast.read:Označeno kao pročitano`,
    );
  }

  protected toggleTrade(book: Book, entry: MyEntry): Promise<void> {
    return this.change(
      book,
      { available_for_trade: !entry.available_for_trade },
      entry.available_for_trade
        ? $localize`:@@book.toast.tradeOff:Sklonjeno iz razmene`
        : $localize`:@@book.toast.tradeOn:Ponuđeno za razmenu`,
    );
  }

  protected own(book: Book): Promise<void> {
    return this.change(
      book,
      { status: 'owned' },
      $localize`:@@book.toast.owned:„${book.title}:title:“ je na tvojoj polici`,
    );
  }

  protected remove(book: Book): void {
    const data: ConfirmData = {
      title: $localize`:@@book.remove.title:Ukloniti knjigu sa police?`,
      message: $localize`:@@book.remove.message:„${book.title}:title:“ više neće biti u tvojoj biblioteci. Tvoja recenzija ostaje.`,
      confirm: $localize`:@@book.remove.confirm:Ukloni`,
    };
    const ref = this.dialog.open<boolean>(ConfirmDialog, {
      data,
      backdropClass: 'bb-backdrop',
      panelClass: 'bb-dialog-panel',
      ariaLabelledBy: 'confirm-title',
    });
    ref.closed.subscribe((yes) => {
      if (!yes) return;
      void this.run(async () => {
        if (!(await this.shelf.remove(book.id))) return false;
        this.entry.set(null);
        this.toasts.show($localize`:@@book.toast.removed:Uklonjeno sa police`);
        return true;
      });
    });
  }

  /** One shelf action at a time; refreshes the counts and owners afterwards. */
  private async run(action: () => Promise<boolean>): Promise<void> {
    if (this.busy()) return;
    if (!this.auth.signedIn()) {
      await this.router.navigate(['/login'], { queryParams: this.loginLink() });
      return;
    }
    this.busy.set(true);
    try {
      const ok = await action().catch(() => false);
      if (ok) this.loaded.reload();
      else this.toasts.show($localize`:@@book.toast.failed:Nije uspelo. Pokušaj ponovo.`);
    } finally {
      this.busy.set(false);
    }
  }
}
