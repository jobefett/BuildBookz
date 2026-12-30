/** What an Edge Function answers when it refuses: `{ error, wait?, … }` with an HTTP status. */
export interface Refusal {
  status: number | null;
  /** Its code, or '' when there was no such answer (no connection, a crash). */
  error: string;
  /** Seconds until the reader may go on (`too_many`). */
  wait?: number;
}

/** Reads the refusal from the error of `client.functions.invoke()`. */
export async function refusalOf<T extends object = object>(
  error: unknown,
): Promise<Refusal & Partial<T>> {
  const response = (error as { context?: Response } | null)?.context;
  const answer: Partial<Refusal & T> | null =
    typeof response?.json === 'function' ? await response.json().catch(() => null) : null;
  return { error: '', ...answer, status: response?.status ?? null } as Refusal & Partial<T>;
}
