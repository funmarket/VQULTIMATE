/** When each place was last confirmed by a visit. Dates only. */
import { supabase } from '@/lib/supabase';

/** Returns null when the dates could not be read, which is not the same as "never confirmed". */
export async function fetchConfirmedDates(placeIds: string[], signal?: AbortSignal): Promise<Map<string, string | null> | null> {
  const { data, error } = await supabase
    .rpc('vq_place_freshness', { p_place_ids: placeIds })
    .abortSignal(signal ?? new AbortController().signal);
  if (error) {
    console.warn('Place freshness unavailable:', error.message);
    return null;
  }
  return new Map((data as { place_id: string; confirmed_at: string | null }[]).map(row => [row.place_id, row.confirmed_at]));
}
