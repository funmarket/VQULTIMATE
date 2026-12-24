import { FRESHNESS } from '../../lib/features';
import { fetchConfirmedDates } from './freshness';
import { supabase } from '@/lib/supabase';
import {
  VibePlace,
  VibeCategory,
  DeviceLocationState,
  UserCoordinates
} from './types';


/**
 * Calculates great-circle distance between two coordinates in meters (Haversine formula).
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * Requests device location once via navigator.geolocation.getCurrentPosition.
 */
export function getDeviceLocation(): Promise<DeviceLocationState> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      resolve({
        status: 'unavailable',
        coords: null,
        error: 'Geolocation is not supported by your browser or environment.'
      });
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          status: 'granted',
          coords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            accuracy: position.coords.accuracy
          }
        });
      },
      (error) => {
        let status: DeviceLocationState['status'] = 'unavailable';
        let errorMsg = 'Unable to determine your position.';

        if (error.code === error.PERMISSION_DENIED) {
          status = 'denied';
          errorMsg = 'Location permission was denied. Please allow location access in your browser settings to enable proximity discovery.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          status = 'unavailable';
          errorMsg = 'GPS sensor or location provider is unavailable.';
        } else if (error.code === error.TIMEOUT) {
          status = 'unavailable';
          errorMsg = 'Location acquisition timed out.';
        }

        resolve({
          status,
          coords: null,
          error: errorMsg
        });
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000
      }
    );
  });
}

/**
 * Continuously watches device location changes and informs subscriber.
 */
export function watchDeviceLocation(
  onUpdate: (state: DeviceLocationState) => void
): () => void {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    onUpdate({
      status: 'unavailable',
      coords: null,
      error: 'Geolocation is not supported by this browser.'
    });
    return () => {};
  }

  const watchId = navigator.geolocation.watchPosition(
    (position) => {
      onUpdate({
        status: 'granted',
        coords: {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy
        }
      });
    },
    (error) => {
      let status: DeviceLocationState['status'] = 'unavailable';
      let errorMsg = 'Location error occurred.';

      if (error.code === error.PERMISSION_DENIED) {
        status = 'denied';
        errorMsg = 'Location access denied by user.';
      } else if (error.code === error.POSITION_UNAVAILABLE) {
        status = 'unavailable';
        errorMsg = 'Location signal currently unavailable.';
      } else if (error.code === error.TIMEOUT) {
        status = 'unavailable';
        errorMsg = 'Location request timed out.';
      }

      onUpdate({
        status,
        coords: null,
        error: errorMsg
      });
    },
    {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 10000
    }
  );

  return () => {
    navigator.geolocation.clearWatch(watchId);
  };
}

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
  return loadPlaces(origin ?? center, category, bounds, signal);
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

  const places: VibePlace[] = data.places.map((p: any) => {
    const dist =
      typeof p.distance_meters === 'number'
        ? p.distance_meters
        : calculateDistanceMeters(targetCoords!.lat, targetCoords!.lng, p.lat, p.lng);

    const activity = stats.get(String(p.id));

    return {
      ...p,
      distance_meters: dist,
      distance_km: Number((dist / 1000).toFixed(2)),
      reviews_count: typeof p.reviews_count === 'number' ? p.reviews_count : undefined,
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
