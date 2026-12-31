import { supabase } from '@/lib/supabase';
import { fetchNearbyPlaces, type VibePlace } from '../d05_places';
import { calculateDistanceMeters } from './deviceLocation';
import { CityPulse, VibePulsesSummary } from './types';

function validCoordinate(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90
    && typeof lng === 'number' && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

/** Current city_pulses rows are a city catalog, not an activity measurement.
 * F04 will establish the authorized aggregate and time window. No historical
 * counts, place check-ins, ratings or synthetic coordinates enter Pulse. */
export async function fetchCityPulses(
  coords: { lat: number; lng: number } | null,
  nearbyPlaces?: Promise<VibePlace[]>
): Promise<VibePulsesSummary> {
  let cities: CityPulse[] = [];
  let source: VibePulsesSummary['source'] = 'unavailable';

  try {
    const { data, error } = await supabase
      .from('city_pulses')
      .select('id,city,region,country,image_url,latitude,longitude')
      .order('city', { ascending: true })
      .limit(50);
    if (!error && data) {
      cities = data.filter(row => row.id && row.city && validCoordinate(row.latitude, row.longitude)).map(row => ({
        id: String(row.id), type: 'city', city: row.city, region: row.region || undefined,
        country: row.country || undefined, activePulses: null,
        imageUrl: typeof row.image_url === 'string' ? row.image_url.trim() : '',
        lat: row.latitude, lng: row.longitude
      }));
      if (cities.length) source = 'city_catalog';
      if (coords && validCoordinate(coords.lat, coords.lng)) {
        cities = cities.map(item => ({
          ...item,
          distanceKm: Number((calculateDistanceMeters(coords.lat, coords.lng, item.lat, item.lng) / 1000).toFixed(2))
        })).sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity));
      }
    }
  } catch {
    // Authorized catalog unavailable; nearby place recommendations remain independent.
  }

  if (cities.length === 0) {
    try {
      // Home passes its already-started D05 request. Other callers may load it once here.
      const realPlaces = await (nearbyPlaces ?? fetchNearbyPlaces(coords));
      cities = realPlaces.filter(place => validCoordinate(place.lat, place.lng)).map(place => ({
        id: place.id, type: 'place', city: place.title, region: place.address,
        activePulses: null, imageUrl: place.image_url || '',
        lat: place.lat, lng: place.lng, distanceKm: place.distance_km,
        isWeekendHighlight: !!place.is_legendary,
        weekendBadgeText: place.is_legendary ? 'Legendary Spot' : undefined,
        placeData: place
      }));
      if (cities.length) source = 'real_places_catalog';
      cities.sort((a, b) => {
        const distA = a.placeData?.distance_meters ?? (a.distanceKm != null ? a.distanceKm * 1000 : 999999);
        const distB = b.placeData?.distance_meters ?? (b.distanceKm != null ? b.distanceKm * 1000 : 999999);
        const distDiff = distA - distB;
        if (Math.abs(distDiff) > 200) return distDiff;
        return (b.placeData?.rating ?? 0) - (a.placeData?.rating ?? 0);
      });
    } catch {
      // D05 catalog unavailable; no fabricated recommendation or zero pulse.
    }
  }

  return { cities, totalCities: cities.length, totalLiveVibes: null,
    source, status: cities.length ? 'ready' : 'unavailable',
    nearestCityName: source === 'city_catalog' && coords && validCoordinate(coords.lat, coords.lng)
      ? cities[0]?.city : undefined };
}
