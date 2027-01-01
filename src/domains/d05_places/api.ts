import { FRESHNESS } from '../../lib/features';
import { fetchConfirmedDates } from './freshness';
import { fetchPlaceStatistics } from './stats';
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

  const stats=await fetchPlaceStatistics(placeIds,signal);

  const confirmed = FRESHNESS && placeIds.length > 0 ? await fetchConfirmedDates(placeIds, signal) : null;

  const places: VibePlace[] = data.places.filter((p:any)=>stats.get(String(p.id))?.status!=='missing').map(({ ai_match_score: _sameForEveryone, ...p }: any) => {
    const dist =
      typeof p.distance_meters === 'number'
        ? p.distance_meters
        : calculateDistanceMeters(targetCoords!.lat, targetCoords!.lng, p.lat, p.lng);

    const activity = stats.get(String(p.id));

    return {
      ...p,
      distance_meters: dist,
      distance_km: Number((dist / 1000).toFixed(2)),
      rating: typeof p.rating === 'number' ? p.rating : undefined,
      reviews_count: typeof p.reviews_count === 'number' ? p.reviews_count : undefined,
      stats_status:activity?.status??'unavailable',
      is_promoted: activity?.status==='available'?activity.reward != null:undefined,
      vq_reward: activity?.reward ?? undefined,
      promotion_pool: activity?.pool ?? undefined,
      vibe_confidence: activity?.confidence ?? undefined,
      confirmations_count: activity?.confirmations ?? undefined,
      checkins_count: activity?.checkins ?? undefined,
      confirmed_at: confirmed?.get(String(p.id))?.confirmed_at,
      reported_at: confirmed?.get(String(p.id))?.reported_at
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

/** Bounded public venue projection. Missing and moderated Places have no coordinates. */
export interface GatheringVenue { place_id: string; name: string; address: string | null; category: string; lat: number; lng: number }
export async function fetchGatheringVenues(ids: string[]): Promise<Map<string, GatheringVenue>> {
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 200);
  if (!unique.length) return new Map();
  const { data, error } = await supabase.rpc('vq_gathering_venues', { p_place_ids: unique });
  if (error || !Array.isArray(data)) return new Map();
  return new Map(data.filter(row => typeof row.lat === 'number' && typeof row.lng === 'number' &&
    Number.isFinite(row.lat) && Number.isFinite(row.lng)).map(row => [row.place_id, row]));
}

/** Public catalog selection, independent of device GPS. */
export async function searchGatheringVenues(query:string,signal?:AbortSignal):Promise<GatheringVenue[]>{
 const request=supabase.rpc('vq_search_gathering_venues',{p_query:query});
 const {data,error}=await (signal?request.abortSignal(signal):request);
 if(error||!Array.isArray(data))throw error||new Error('Venue search unavailable.');
 return data;
}

/** Open a gathering's actual visible Place from any surface, without GPS or fake data. */
export async function fetchGatheringPlace(id:string):Promise<VibePlace|null>{
 const {data,error}=await supabase.from('places').select('id,name,address,category,description,image_url,lat,lng,created_by,pulse_intensity,opening_hours,phone,price_band,is_legendary').eq('id',id).maybeSingle();
 if(error)throw error;
 if(!data)return null;
 const stats=(await fetchPlaceStatistics([id])).get(id);
 if(stats?.status==='missing')return null;
 return {...data,title:data.name,description:data.description||'',image_url:data.image_url||'',address:data.address||'',created_by:data.created_by||'',category:data.category as VibeCategory,stats_status:stats?.status??'unavailable',checkins_count:stats?.checkins??undefined,vibe_confidence:stats?.confidence??undefined,confirmations_count:stats?.confirmations??undefined};
}
