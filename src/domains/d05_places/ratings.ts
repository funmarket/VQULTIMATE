/** Star ratings people give to a place. The database keeps one per person and works out the average. */
import { supabase } from '@/lib/supabase';

export interface PlaceRating { rating: number | null; reviews_count: number }

export async function fetchMyPlaceRating(placeId: string): Promise<number | null> {
  const { data, error } = await supabase.rpc('vq_my_place_rating', { p_place_id: placeId });
  if (error) console.warn('Your rating could not be read:', error.message);
  return typeof data === 'number' ? data : null;
}

/** Returns the new average, or null when the rating was not saved. */
export async function ratePlace(placeId: string, stars: number): Promise<PlaceRating | null> {
  const { data, error } = await supabase.rpc('vq_rate_place', { p_place_id: placeId, p_rating: stars });
  if (error) console.warn('Rating not saved:', error.message);
  return error ? null : (data as PlaceRating);
}
