import {
  ChangeDetectionStrategy,
  Component,
  LOCALE_ID,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkMenu, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import type { ConnectedPosition } from '@angular/cdk/overlay';
import { LucideArrowUpDown } from '@lucide/angular';

import { Auth } from '../../core/auth/auth';
import { type LibraryEntry, Shelf } from '../../core/books/shelf';
import { BookRow } from '../../shared/ui/book-row';

type Group = 'all' | 'read' | 'wish' | 'trade';
type Sort = 'added' | 'title' | 'rating';

const GROUPS: Record<Group, (entry: LibraryEntry) => boolean> = {
  all: () => true,
  read: (e) => e.read,
  wish: (e) => e.status === 'wishlist',
  trade: (e) => e.available_for_trade,
};

const BELOW_END: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 6 },
];

/** "My library": the signed-in reader's shelf with tabs, a filter and sorting. */
@Component({
  selector: 'app-library',
  imports: [RouterLink, CdkMenu, CdkMenuItemRadio, CdkMenuTrigger, LucideArrowUpDown, BookRow],
  templateUrl: './library.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Library {
  private readonly shelf = inject(Shelf);
  private readonly locale = inject(LOCALE_ID);
  protected readonly auth = inject(Auth);

  protected readonly belowEnd = BELOW_END;
  protected readonly group = signal<Group>('all');
  protected readonly sort = signal<Sort>('added');
  protected readonly filter = signal('');

  protected readonly groups: { id: Group; label: string }[] = [
    { id: 'all', label: $localize`:@@library.tab.all:Sve` },
    { id: 'read', label: $localize`:@@library.tab.read:Pročitano` },
    { id: 'wish', label: $localize`:@@library.tab.wish:Želim` },
    { id: 'trade', label: $localize`:@@library.tab.trade:Za razmenu` },
  ];
  protected readonly sorts: { id: Sort; label: string }[] = [
    { id: 'added', label: $localize`:@@library.sort.added:Poslednje dodate` },
    { id: 'title', label: $localize`:@@library.sort.title:Naslov A–Ž` },
    { id: 'rating', label: $localize`:@@library.sort.rating:Moja ocena` },
  ];

  private readonly loaded = resource({
    params: () => ({ user: this.auth.user()?.id }),
    loader: ({ params }) => (params.user ? this.shelf.library() : Promise.resolve([])),
  });

  protected readonly entries = computed(() => this.loaded.value() ?? []);
  protected readonly ready = computed(() => this.loaded.hasValue());

  protected readonly counts = computed(() => {
    const entries = this.entries();
    return Object.fromEntries(
      (Object.keys(GROUPS) as Group[]).map((g) => [g, entries.filter(GROUPS[g]).length]),
    ) as Record<Group, number>;
  });

  protected readonly visible = computed(() => {
    const needle = plain(this.filter().trim());
    const collator = new Intl.Collator(this.locale);
    const list = this.entries()
      .filter(GROUPS[this.group()])
      .filter(
        (e) => !needle || plain(`${e.book.title} ${e.book.authors.join(' ')}`).includes(needle),
      );
    switch (this.sort()) {
      case 'title':
        return list.sort((a, b) => collator.compare(a.book.title, b.book.title));
      case 'rating':
        return list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      default:
        return list.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
  });
}

/** Case and accents do not matter when filtering ("andric" finds "Andrić"). */
function plain(value: string): string {
  return value
    .toLowerCase()
    .replace(/đ/g, 'd')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}
