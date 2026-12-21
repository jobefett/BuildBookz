/**
 * What the quick guide remembers in the browser: that the reader closed it, so the home page
 * does not invite them again. Nothing of it goes to the server.
 */

const CLOSED = 'bb-guide';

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
