import { FRESHNESS } from '../../lib/features';
import { fetchConfirmedDates } from './freshness';
import { supabase } from '@/lib/supabase';
import { calculateDistanceMeters, getDeviceLocation, UserCoordinates } from '../d04_geo_presence';
import { VibePlace, VibeCategory } from './types';

export interface MapBounds {
  minLng: number;
  minLat: number;
  maxLng: number;
  maxLat: number;
}

/**
 * Public domain API: Fetches real nearby places from the Supabase Edge Function 'nearby-places'
 * and adds each place's activity from vq_place_stats.
 */
export async function fetchNearbyPlaces(
  coords: UserCoordinates | null,
  category?: VibeCategory | 'All'
): Promise<VibePlace[]> {
  let targetCoords = coords;

  if (!targetCoords || isNaN(targetCoords.lat) || isNaN(targetCoords.lng)) {
    const locState = await getDeviceLocation();
    if (locState.status === 'granted' && locState.coords) {
      targetCoords = locState.coords;
    }
  }

  if (!targetCoords || isNaN(targetCoords.lat) || isNaN(targetCoords.lng)) {
    return [];
  }

  try {
    return (await loadPlaces(targetCoords, category)).places;
  } catch (err) {
    console.warn('fetchNearbyPlaces failure:', err);
    return [];
  }
}

/**
 * Places inside the visible part of the map. Works without a device location.
 * Throws on failure or cancellation so the map keeps what it already shows.
 */
export async function fetchPlacesInView(
  origin: UserCoordinates | null,
  category: VibeCategory | 'All',
  bounds: MapBounds,
  signal: AbortSignal
): Promise<{ places: VibePlace[]; truncated: boolean }> {
  const center = {
    lat: (bounds.minLat + bounds.maxLat) / 2,
    lng: bounds.minLng <= bounds.maxLng ? (bounds.minLng + bounds.maxLng) / 2 : bounds.minLng
  };
  const result = await loadPlaces(origin ?? center, category, bounds, signal);
  // Measured from the middle of the map, so not how far the person is.
  return origin ? result : { ...result, places: result.places.map(place => ({ ...place, distance_meters: undefined, distance_km: undefined })) };
}

async function loadPlaces(
  targetCoords: UserCoordinates,
  category?: VibeCategory | 'All',
  bounds?: MapBounds,
  signal?: AbortSignal
): Promise<{ places: VibePlace[]; truncated: boolean }> {
  const selectedCategory = category || 'All';
  const { data, error } = await supabase.functions.invoke('nearby-places', {
    body: {
      lat: targetCoords.lat,
      lng: targetCoords.lng,
      category: selectedCategory,
      ...(bounds ? { bounds } : {})
    },
    signal
  });

  if (error || !data || !Array.isArray(data.places)) {
    throw error ?? new Error('Invalid places response');
  }

  const placeIds: string[] = data.places.map((p: any) => p.id).filter(Boolean);

  type PlaceStats = { place_id: string; reward: number | null; pool: number | null; confidence: number | null; confirmations: number; checkins: number };
  const stats = new Map<string, PlaceStats>();
  if (placeIds.length > 0) {
    // Places still show without these numbers if this one request fails.
    const { data: rows, error: statsError } = await supabase
      .rpc('vq_place_stats', { p_place_ids: placeIds })
      .abortSignal(signal ?? new AbortController().signal);
    if (statsError) console.warn('Place activity unavailable:', statsError.message);
    for (const row of (rows ?? []) as PlaceStats[]) stats.set(row.place_id, row);
  }

  const confirmed = FRESHNESS && placeIds.length > 0 ? await fetchConfirmedDates(placeIds, signal) : null;

  const places: VibePlace[] = data.places.map(({ ai_match_score: _sameForEveryone, ...p }: any) => {
    const dist =
      typeof p.distance_meters === 'number'
        ? p.distance_meters
        : calculateDistanceMeters(targetCoords!.lat, targetCoords!.lng, p.lat, p.lng);

    const activity = stats.get(String(p.id));
    // The table fills these two in when nobody rated the place.
    const sampleRating = Number(p.rating) === 4.5 && Number(p.reviews_count) === 25;

    return {
      ...p,
      distance_meters: dist,
      distance_km: Number((dist / 1000).toFixed(2)),
      rating: typeof p.rating === 'number' && !sampleRating ? p.rating : undefined,
      reviews_count: typeof p.reviews_count === 'number' && !sampleRating ? p.reviews_count : undefined,
      is_promoted: activity?.reward != null,
      vq_reward: activity?.reward ?? undefined,
      promotion_pool: activity?.pool ?? undefined,
      vibe_confidence: activity?.confidence ?? undefined,
      confirmations_count: Number(activity?.confirmations ?? 0),
      checkins_count: Number(activity?.checkins ?? 0),
      confirmed_at: confirmed ? confirmed.get(String(p.id)) ?? null : undefined
    };
  });

  places.sort((a, b) => (a.distance_meters ?? Infinity) - (b.distance_meters ?? Infinity));
  signal?.throwIfAborted();
  return { places, truncated: Boolean(data.truncated) };
}

export const fetchNearbyVibePlaces = fetchNearbyPlaces;

export async function fetchVibePlaces(category?: VibeCategory): Promise<VibePlace[]> {
  return fetchNearbyPlaces(null, category);
}
