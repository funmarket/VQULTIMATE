import { supabase } from '@/lib/supabase';
import { fetchNearbyPlaces, type VibePlace } from '../d05_places';
import { calculateDistanceMeters } from './deviceLocation';
import { CityPulse, VibePulsesSummary, PulseActivitySummary } from './types';
import { validCoordinate } from './mapFocus';

type AggregateCity = { id: string; city: string; region: string | null; country: string; image_url: string; latitude: number; longitude: number; active_members: number | null };
function validCount(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0);
}
function measuredCity(row: AggregateCity): CityPulse {
  return { id: String(row.id), type: 'city', city: row.city, region: row.region || undefined,
    country: row.country || undefined, activePulses: row.active_members,
    imageUrl: typeof row.image_url === 'string' ? row.image_url.trim() : '', lat: row.latitude, lng: row.longitude };
}

/** The old city_pulses counters are intentionally never read. Only the D04-owned
 * privacy-bucketed aggregate of actual opted-in authenticated interactions counts. */
export async function fetchCityPulses(
  coords: { lat: number; lng: number } | null,
  nearbyPlaces?: Promise<VibePlace[]>
): Promise<VibePulsesSummary> {
  let cities: CityPulse[] = [];
  let source: VibePulsesSummary['source'] = 'unavailable';
  let activity: PulseActivitySummary | undefined;
  let totalLiveVibes: number | null = null;

  try {
    const { data, error } = await supabase.rpc('d04_pulse_summary');
    if (error || !data || data.window_minutes !== 30 || data.privacy_bucket !== 5 || typeof data.as_of !== 'string' ||
      !validCount(data.total_count) || !Number.isSafeInteger(data.catalog_size) || data.catalog_size < 0 ||
      !Array.isArray(data.cities) || !Array.isArray(data.countries) ||
      !data.cities.every((r: AggregateCity) => typeof r?.id === 'string' && !!r.city && !!r.country && validCoordinate(r.latitude,r.longitude) && validCount(r.active_members)) ||
      !data.countries.every((r: {country:string;active_members:unknown}) => typeof r?.country === 'string' && validCount(r.active_members))) throw Error('Pulse measurement unavailable.');
    cities = data.cities.map(measuredCity);
    activity = { asOf: data.as_of, windowMinutes: data.window_minutes, privacyBucket: data.privacy_bucket,
      catalogSize: data.catalog_size, countries: data.countries.map((r: {country:string;active_members:number|null}) => ({ country:r.country, activeMembers:r.active_members })) };
    totalLiveVibes = data.total_count;
    if (cities.length) source = 'city_catalog';
    if (coords && validCoordinate(coords.lat, coords.lng)) {
      cities = cities.map(item => ({ ...item, distanceKm: Number((calculateDistanceMeters(coords.lat,coords.lng,item.lat,item.lng)/1000).toFixed(2)) }));
    }
  } catch {
    // Catalog browsing remains usable even before/after an aggregate outage.
  }


  if (!activity) try {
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

  const nearest = source === 'city_catalog' && coords && validCoordinate(coords.lat, coords.lng)
    ? [...cities].sort((a,b)=>(a.distanceKm??Infinity)-(b.distanceKm??Infinity))[0] : undefined;
  return { cities, totalCities: source === 'city_catalog' ? (activity?.catalogSize ?? cities.length) : cities.length,
    totalLiveVibes: source === 'city_catalog' ? totalLiveVibes : null,
    source, status: cities.length ? 'ready' : 'unavailable', activity: source === 'city_catalog' ? activity : undefined,
    nearestCityName: nearest?.city };
}
