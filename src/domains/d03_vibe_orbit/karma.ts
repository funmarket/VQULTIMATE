/** Vibe Karma: VQ left at a place for the people who show up. The server decides every amount. */
import { supabase } from '@/lib/supabase';

/** Arrivals are paid by the check-in itself, at most this much each. */
export const KARMA_PER_VISIT = 10;
export type KarmaError = 'signIn' | 'amount' | 'balance' | 'gone' | 'failed';

/** Reuse `key` when trying again, so one gift is never paid twice. */
export async function sendKarma(placeId: string, amount: number, key: string): Promise<{ success: true } | { success: false; error: KarmaError }> {
  const { data, error } = await supabase.rpc('rpc_send_karma', { p_place_id: placeId, p_amount: amount, p_key: key });
  if (!error && data?.success) return { success: true };
  if (error) console.warn('rpc_send_karma failed', error.code);
  const known: KarmaError[] = ['amount', 'balance', 'gone'];
  return { success: false, error: error?.code === '42501' ? 'signIn' : known.find(name => name === data?.error) ?? 'failed' };
}

/** VQ waiting at one place and how much was left there. Null when it could not be read. */
export async function fetchPlaceKarma(placeId: string): Promise<{ waiting: number; given: number } | null> {
  const { data, error } = await supabase.rpc('vq_place_karma', { p_place_ids: [placeId] });
  if (error || !Array.isArray(data)) return null;
  return { waiting: Number(data[0]?.waiting ?? 0), given: Number(data[0]?.given ?? 0) };
}

/** Your own score and what is still waiting. Private: only the signed-in person can read it. */
export async function fetchMyKarma(): Promise<{ score: number; waiting: number } | null> {
  const { data, error } = await supabase.rpc('rpc_my_karma');
  return error || !data ? null : { score: Number(data.score), waiting: Number(data.waiting) };
}
