import type { Supabase } from '../supabase/supabase';

/** What waits for the signed-in reader: answers to give (received) and choices to confirm (sent). */
export interface TradesWaiting {
  received: number;
  sent: number;
}

export const NONE_WAITING: TradesWaiting = { received: 0, sent: 0 };

/**
 * Counts the open requests and offers that wait for `me`: requests to their books and offers of
 * books they want (until they answer one with a book), and the books other readers chose in
 * answer to their offers. On its own, so that the menu's counts do not bring the whole `Trades`
 * service into the first load.
 */
export async function tradesWaiting(supabase: Supabase, me: string): Promise<TradesWaiting> {
  if (!supabase.client) return NONE_WAITING;
  const { data } = await supabase.db
    .from('trade_requests')
    .select('owner_id, initiator')
    .eq('status', 'pending')
    .or(
      `and(initiator.eq.requester,owner_id.eq.${me}),` +
        `and(initiator.eq.owner,requester_id.eq.${me},answered_at.is.null),` +
        `and(initiator.eq.owner,owner_id.eq.${me},answered_at.not.is.null)`,
    )
    .limit(500);
  const sent = (data ?? []).filter((row) => row.initiator === 'owner' && row.owner_id === me);
  return { received: (data?.length ?? 0) - sent.length, sent: sent.length };
}
