/**
 * What the mini guide remembers in the browser: that the reader closed it (so the home page
 * does not invite them again) and the book a guest chose in it (put on their shelf once they
 * have an account). Nothing of it goes to the server.
 */

const CLOSED = 'bb-guide';
const PICK = 'bb-guide-book';
/** A choice older than this is forgotten: it may have been somebody else on the same computer. */
const PICK_DAYS = 30;

export interface GuidePick {
  id: string;
  title: string;
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    // storage refused (privacy settings): the guide simply forgets
    return null;
  }
}

/** The reader closed or finished the guide; the home page does not invite them again. */
export function guideClosed(): boolean {
  return storage()?.getItem(CLOSED) === 'closed';
}

export function closeGuide(): void {
  storage()?.setItem(CLOSED, 'closed');
}

/** The book a guest said they have at home: it waits for them until they sign in. */
export function rememberPick(book: GuidePick): void {
  storage()?.setItem(PICK, JSON.stringify({ id: book.id, title: book.title, at: Date.now() }));
}

export function forgetPick(): void {
  storage()?.removeItem(PICK);
}

/** The waiting book, once; null when there is none or it is too old. */
export function takePick(now = Date.now()): GuidePick | null {
  const store = storage();
  const raw = store?.getItem(PICK);
  if (!store || !raw) return null;
  store.removeItem(PICK);
  try {
    const pick = JSON.parse(raw) as Partial<GuidePick & { at: number }>;
    const fresh = typeof pick.at === 'number' && now - pick.at < PICK_DAYS * 86_400_000;
    return fresh && typeof pick.id === 'string' && typeof pick.title === 'string'
      ? { id: pick.id, title: pick.title }
      : null;
  } catch {
    return null;
  }
}
