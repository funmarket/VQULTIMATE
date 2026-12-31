import { VibePlace } from '../d05_places';

export type VibePulseCardType = 'city' | 'place' | 'promotional_ad';

export interface CityPulse {
  id: string;
  type: VibePulseCardType;
  city: string;
  region?: string;
  country?: string;
  /** Null means no authorized live measurement; zero is a measured zero. */
  activePulses: number | null;
  imageUrl: string;
  lat: number;
  lng: number;
  distanceKm?: number;
  isWeekendHighlight?: boolean;
  weekendBadgeText?: string;
  lastUpdated?: string;
  isBookmarked?: boolean;
  placeData?: VibePlace;
  adData?: {
    sponsorName: string;
    headline: string;
    ctaText: string;
    ctaUrl: string;
  };
}

export interface VibePulsesSummary {
  cities: CityPulse[];
  totalCities: number;
  totalLiveVibes: number | null;
  status: 'loading' | 'ready' | 'unavailable';
  nearestCityName?: string;
  source: 'city_catalog' | 'real_places_catalog' | 'unavailable';
}
