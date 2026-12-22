import { Dialog } from '@angular/cdk/dialog';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { of } from 'rxjs';

import { Auth } from '../../core/auth/auth';
import { Shelf, type ShelfStatus } from '../../core/books/shelf';
import type { EditionDialogData } from './open-edition-dialog';
import { ShelfActions, type ShelfActionChange } from './shelf-actions';
import { Toasts } from './toast';

const BOOK = {
  title: 'Dina',
  authors: ['Frank Herbert'],
  cover_url: null,
  cover_c1: null,
  cover_c2: null,
};
/** What the edition dialog answers. */
const CHOSEN = { ...BOOK, id: 'b2', slug: 'dina-laguna' };

function setup(opts: {
  status: ShelfStatus | null | undefined;
  id?: string | null;
  signedIn?: boolean;
  exact?: boolean;
  resolve?: (() => Promise<string | null>) | null;
  /** The status after put(). */
  put?: ShelfStatus;
  chosen?: typeof CHOSEN | undefined;
}) {
  const calls: string[] = [];
  const shelf = {
    put: vi.fn(async (id: string, status: ShelfStatus, chosen = false) => {
      calls.push(`put ${id} ${status}${chosen ? ' chosen' : ''}`);
      return opts.put ?? status;
    }),
  };
  const dialog = {
    openDialogs: [],
    open: vi.fn<(component: unknown, config: { data: EditionDialogData }) => unknown>(() => ({
      closed: of(opts.chosen),
    })),
  };
  const toasts = { show: vi.fn() };
  const router = { url: '/books/add?q=dune', navigate: vi.fn(async () => true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Shelf, useValue: shelf },
      { provide: Toasts, useValue: toasts },
      { provide: Router, useValue: router },
      { provide: Dialog, useValue: dialog },
      { provide: Auth, useValue: { signedIn: signal(opts.signedIn ?? true) } },
    ],
  });
  const fixture = TestBed.createComponent(ShelfActions);
  fixture.componentRef.setInput('book', { ...BOOK, id: opts.id === undefined ? 'b1' : opts.id });
  fixture.componentRef.setInput('status', opts.status);
  fixture.componentRef.setInput('exact', !!opts.exact);
  if (opts.resolve) fixture.componentRef.setInput('resolve', opts.resolve);
  const changes: ShelfActionChange[] = [];
  fixture.componentInstance.changed.subscribe((c) => changes.push(c));
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (name: RegExp) =>
    [...el.querySelectorAll('button')].find((b) => name.test(b.textContent ?? ''));
  const click = async (name: RegExp) => {
    button(name)!.click();
    await fixture.whenStable();
  };
  return { el, button, click, calls, changes, toasts, router, dialog };
}

describe('ShelfActions', () => {
  it('offers both buttons for a book that is not on the shelf, with the title in their names', () => {
    const { button } = setup({ status: null });
    expect(button(/U biblioteku/)?.textContent).toContain('Dina');
    expect(button(/Želim/)?.textContent).toContain('Dina');
  });

  it('shows nothing while the status is unknown and a label for an owned book', () => {
    expect(setup({ status: undefined }).el.textContent?.trim()).toBe('');
    TestBed.resetTestingModule();
    const owned = setup({ status: 'owned' });
    expect(owned.el.querySelectorAll('button')).toHaveLength(0);
    expect(owned.el.textContent).toContain('U biblioteci');
  });

  it('wishes for the book in any edition and reports the new status', async () => {
    const { click, calls, changes, toasts, dialog } = setup({ status: null });
    await click(/Želim/);
    expect(calls).toEqual(['put b1 wishlist']);
    expect(changes).toEqual([{ bookId: 'b1', status: 'wishlist' }]);
    expect(toasts.show).toHaveBeenCalledWith('„Dina“ je na listi želja, u bilo kom izdanju.');
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('asks which edition the reader has, also when a wish comes true', async () => {
    const { click, calls, button, changes, dialog } = setup({
      status: 'wishlist',
      chosen: CHOSEN,
    });
    expect(button(/Želim/)).toBeUndefined();
    await click(/U biblioteku/);
    await vi.waitFor(() => expect(changes).toHaveLength(1));
    expect(dialog.open.mock.calls[0][1].data).toMatchObject({ mode: 'own', bookId: 'b1' });
    // the dialog itself puts the copy on the shelf
    expect(calls).toEqual([]);
    expect(changes).toEqual([{ bookId: 'b2', status: 'owned', edition: CHOSEN }]);
  });

  it('changes nothing when the dialog is closed without an answer', async () => {
    const { click, changes, dialog } = setup({ status: null });
    await click(/U biblioteku/);
    await vi.waitFor(() => expect(dialog.open).toHaveBeenCalled());
    await Promise.resolve();
    expect(changes).toEqual([]);
  });

  it('does not ask when an ISBN already said which edition it is', async () => {
    const resolve = vi.fn(async () => 'b9');
    const opts = { status: null, id: null, exact: true, resolve };
    const { click, calls, changes, dialog } = setup(opts);
    await click(/U biblioteku/);
    expect(resolve).toHaveBeenCalled();
    expect(calls).toEqual(['put b9 owned chosen']);
    expect(changes).toEqual([{ bookId: 'b9', status: 'owned' }]);
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('does not shelve when storing failed (the page already told the reader)', async () => {
    const { click, calls, toasts } = setup({ status: null, id: null, resolve: async () => null });
    await click(/Želim/);
    expect(calls).toEqual([]);
    expect(toasts.show).not.toHaveBeenCalled();
  });

  it('never moves an owned book back to the wishlist', async () => {
    const { click, calls, changes } = setup({ status: null, put: 'owned' });
    await click(/Želim/);
    expect(calls).toEqual(['put b1 wishlist']);
    expect(changes).toEqual([{ bookId: 'b1', status: 'owned' }]);
  });

  it('sends a guest to sign-in and back', async () => {
    const { click, calls, router } = setup({ status: null, signedIn: false });
    await click(/U biblioteku/);
    expect(calls).toEqual([]);
    expect(router.navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { next: '/books/add?q=dune' },
    });
  });
});
