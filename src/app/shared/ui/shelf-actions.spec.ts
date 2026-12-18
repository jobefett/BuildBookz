import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { Auth } from '../../core/auth/auth';
import { Shelf, type ShelfStatus } from '../../core/books/shelf';
import { ShelfActions, type ShelfActionChange } from './shelf-actions';
import { Toasts } from './toast';

const entry = (status: ShelfStatus) => ({ status, read: false, available_for_trade: false });

function setup(opts: {
  status: ShelfStatus | null | undefined;
  id?: string | null;
  signedIn?: boolean;
  resolve?: (() => Promise<string | null>) | null;
  add?: ShelfStatus | null;
  existing?: ShelfStatus | null;
}) {
  const calls: string[] = [];
  const shelf = {
    add: vi.fn(async (id: string, status: ShelfStatus) => {
      calls.push(`add ${id} ${status}`);
      return opts.add === null ? null : entry(opts.add ?? status);
    }),
    update: vi.fn(async (id: string, change: { status: ShelfStatus }) => {
      calls.push(`update ${id} ${change.status}`);
      return entry(change.status);
    }),
    entry: vi.fn(async () => (opts.existing ? entry(opts.existing) : null)),
  };
  const toasts = { show: vi.fn() };
  const router = { url: '/books/add?q=dune', navigate: vi.fn(async () => true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: Shelf, useValue: shelf },
      { provide: Toasts, useValue: toasts },
      { provide: Router, useValue: router },
      { provide: Auth, useValue: { signedIn: signal(opts.signedIn ?? true) } },
    ],
  });
  const fixture = TestBed.createComponent(ShelfActions);
  fixture.componentRef.setInput('book', {
    id: opts.id === undefined ? 'b1' : opts.id,
    title: 'Dina',
  });
  fixture.componentRef.setInput('status', opts.status);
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
  return { el, button, click, calls, changes, toasts, router };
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

  it('adds the book and reports the new status', async () => {
    const { click, calls, changes, toasts } = setup({ status: null });
    await click(/Želim/);
    expect(calls).toEqual(['add b1 wishlist']);
    expect(changes).toEqual([{ bookId: 'b1', status: 'wishlist' }]);
    expect(toasts.show).toHaveBeenCalledWith('Dodato na listu želja');
  });

  it('moves a wished-for book to the library', async () => {
    const { click, calls, button } = setup({ status: 'wishlist' });
    expect(button(/Želim/)).toBeUndefined();
    await click(/U biblioteku/);
    expect(calls).toEqual(['update b1 owned']);
  });

  it('stores a search hit first, then shelves the stored book', async () => {
    const order: string[] = [];
    const resolve = vi.fn(async () => {
      order.push('resolve');
      return 'b9';
    });
    const { click, calls, changes } = setup({ status: null, id: null, resolve });
    await click(/U biblioteku/);
    expect(order).toEqual(['resolve']);
    expect(calls).toEqual(['add b9 owned']);
    expect(changes).toEqual([{ bookId: 'b9', status: 'owned' }]);
  });

  it('does not shelve when storing failed (the page already told the reader)', async () => {
    const { click, calls, toasts } = setup({ status: null, id: null, resolve: async () => null });
    await click(/U biblioteku/);
    expect(calls).toEqual([]);
    expect(toasts.show).not.toHaveBeenCalled();
  });

  it('never moves an owned book back to the wishlist', async () => {
    const { click, calls, changes } = setup({ status: null, add: null, existing: 'owned' });
    await click(/Želim/);
    expect(calls).toEqual(['add b1 wishlist']);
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
