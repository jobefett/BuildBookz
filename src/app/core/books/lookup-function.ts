import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '../supabase/database.types';

/**
 * unavailable: Open Library does not answer; exists, other_book: a described edition (or its
 * ISBN) is already known, of this book or of another one; not_yours: others have the edition.
 */
export type LookupErrorCode =
  'unavailable' | 'not_found' | 'exists' | 'other_book' | 'not_yours' | 'failed';

/** The edition an answer of lookup-book is about: stored (`book_id`) or in Open Library (`id`). */
export interface NamedEdition {
  id: string | null;
  book_id: string | null;
  title: string;
  publisher: string | null;
  year: number | null;
}

export type LookupResult<T> =
  { ok: true; value: T } | { ok: false; code: LookupErrorCode; edition: NamedEdition | null };

const failed = (code: LookupErrorCode, edition: NamedEdition | null = null) =>
  ({ ok: false, code, edition }) as const;

const NAMED: readonly string[] = ['exists', 'other_book', 'not_yours', 'not_found'];

/** Calls the Edge Function lookup-book (signed-in readers only). */
export async function callLookup<T>(
  client: SupabaseClient<Database> | null,
  body: Record<string, unknown>,
): Promise<LookupResult<T>> {
  if (!client) return failed('unavailable');
  const { data, error } = await client.functions.invoke<T>('lookup-book', { body });
  if (!error && data) return { ok: true, value: data };
  const response = (error as { context?: Response } | null)?.context;
  if (response?.status === 502) return failed('unavailable');
  const answer: { error?: string; edition?: NamedEdition | null } | null =
    typeof response?.json === 'function' ? await response.json().catch(() => null) : null;
  const code = answer?.error ?? '';
  return NAMED.includes(code)
    ? failed(code as LookupErrorCode, answer?.edition ?? null)
    : failed('failed');
}
