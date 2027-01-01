import type { CityMapFocus, CityPulse } from './types';

export function validCoordinate(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90
    && typeof lng === 'number' && Number.isFinite(lng) && Math.abs(lng) <= 180;
}

/** Only a canonical city card can explicitly focus Explore. Never substitute the device position. */
export function cityMapFocus(city?: CityPulse): CityMapFocus | null {
  if (!city || city.type !== 'city' || !city.id || !city.city || !validCoordinate(city.lat, city.lng)) return null;
  return { id: city.id, label: [city.city, city.country].filter(Boolean).join(', '), lat: city.lat, lng: city.lng };
}

/** City focus wins over GPS at map mount. GPS coordinates are still passed separately for the user beacon. */
export function initialOrbitView(city: CityMapFocus | null | undefined, device: { lat: number; lng: number } | null) {
  if (city && validCoordinate(city.lat, city.lng)) return { center: [city.lng, city.lat] as [number, number], zoom: 11.5 };
  if (device && validCoordinate(device.lat, device.lng)) return { center: [device.lng, device.lat] as [number, number], zoom: 13.5 };
  return null;
}
