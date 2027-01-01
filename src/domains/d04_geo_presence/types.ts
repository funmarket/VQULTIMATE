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

/** A map navigation target, never a claim about someone's physical location. */
export interface CityMapFocus {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

export interface PulseActivitySummary {
  asOf: string;
  windowMinutes: number;
  privacyBucket: number;
  countries: Array<{ country: string; activeMembers: number | null }>;
  catalogSize: number;
}

export interface VibePulsesSummary {
  cities: CityPulse[];
  totalCities: number;
  totalLiveVibes: number | null;
  status: 'loading' | 'ready' | 'unavailable';
  nearestCityName?: string;
  /** Present only after a successful, authorized aggregate read; null counts mean suppressed small groups. */
  activity?: PulseActivitySummary;
  source: 'city_catalog' | 'real_places_catalog' | 'unavailable';
}
