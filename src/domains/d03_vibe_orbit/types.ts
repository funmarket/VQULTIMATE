export type VibeCategory = 'Food' | 'Art' | 'Spots' | 'Culture' | 'Night Owl';

export type GeolocationStatus =
  | 'not-requested'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'unavailable';

export interface UserCoordinates {
  lat: number;
  lng: number;
  accuracy?: number;
}

export interface DeviceLocationState {
  status: GeolocationStatus;
  coords: UserCoordinates | null;
  error?: string;
}

export interface VibePlace {
  id: string;
  title: string;
  category: VibeCategory;
  description: string;
  image_url: string;
  lat: number;
  lng: number;
  pulse_intensity: number; // 1 to 10
  vq_reward?: number;
  created_by: string;
  address: string;
  distance_meters?: number;
  distance_km?: number;
  // Extended reference fields from PO Place catalog & VenueDetailSheet
  rating?: number;
  reviews_count?: number;
  checkins_count?: number;
  vibe_confidence?: number;
  confirmations_count?: number;
  is_legendary?: boolean;
  phone?: string;
  price_band?: string;
  ai_match_score?: number;
  ai_match_breakdown?: { label: string; delta: string; points: number }[];
  is_promoted?: boolean;
  promotion_pool?: number;
  vibe_validations_count?: number;
  open_now?: boolean;
  /** OpenStreetMap opening_hours text, when someone supplied it. */
  opening_hours?: string | null;
  /** Last visit that confirmed the place; null means none yet, undefined means unknown. */
  confirmed_at?: string | null;
}
