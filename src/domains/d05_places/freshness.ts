/** Dates of actual positive and negative Vibe Validate results; never expose who. */
import { supabase } from '@/lib/supabase';

export interface PlaceFreshnessDates {
  confirmed_at: string | null;
  reported_at: string | null;
}

/** Null means read unavailable, not that no validation exists. Absent IDs are not visible. */
export async function fetchConfirmedDates(placeIds: string[], signal?: AbortSignal): Promise<Map<string, PlaceFreshnessDates> | null> {
  const { data, error } = await supabase
    .rpc('vq_place_freshness', { p_place_ids: placeIds })
    .abortSignal(signal ?? new AbortController().signal);
  if (error || !Array.isArray(data)) {
    if (!signal?.aborted) console.warn('Place freshness unavailable:', error?.message);
    return null;
  }
  return new Map((data as ({ place_id: string } & PlaceFreshnessDates)[]).map(({ place_id, confirmed_at, reported_at }) =>
    [place_id, { confirmed_at, reported_at }]));
}

// Reuse the app's local domain event pattern: publish only database-read values.
const FRESHNESS_UPDATED = 'vibequest:place-freshness-updated';
export function publishFreshnessRead(placeId: string, dates: PlaceFreshnessDates) {
  window.dispatchEvent(new CustomEvent(FRESHNESS_UPDATED, { detail: { placeId, dates } }));
}
export function subscribeToFreshnessReads(handler: (placeId: string, dates: PlaceFreshnessDates) => void) {
  const listener = (event: Event) => {
    const { placeId, dates } = (event as CustomEvent<{placeId: string; dates: PlaceFreshnessDates}>).detail;
    handler(placeId, dates);
  };
  window.addEventListener(FRESHNESS_UPDATED, listener);
  return () => window.removeEventListener(FRESHNESS_UPDATED, listener);
}
