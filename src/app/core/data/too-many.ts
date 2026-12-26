/** What the database answers when a reader sent too many (private.limit_writes): HTTP 429. */
const TOO_MANY = 'PT429';

/** Throws such an answer, so that the page can say until when; other errors stay with the caller. */
export function throwTooMany(error: { code?: string } | null): void {
  if (error?.code === TOO_MANY) throw error;
}

/** The seconds to wait, when the error is such an answer; null otherwise. */
export function waitOf(error: unknown): number | null {
  const { code, details } = (error ?? {}) as { code?: string; details?: string | null };
  return code === TOO_MANY ? Number(details) || 0 : null;
}
