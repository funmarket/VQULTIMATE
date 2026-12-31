export type SuggestionCategory = 'place' | 'event' | 'vibe';

export interface FlashEvent {
  id: string;
  title: string;
  description?: string;
  place_id?: string | null;
  secret_id?: string | null;
  starts_at?: string;
  ends_at: string;
  seconds_left: number;
  kind: 'secret_party' | 'after_hours' | 'private_game' | 'happy_hour' | 'limited_promo' | 'other';
}

/** Unavailable is not a successfully loaded empty feed. D11 owns the capability. */
export type D11Read<T> =
  | { status: 'unavailable'; reason: string }
  | { status: 'loading' }
  | { status: 'ready'; data: T };

export interface OfficialEventCard {
  id: string;
  title: string;
  category: string;
  badge: string;
  venue: string;
  host: string;
  location: string;
  timeStatus: string;
  isLive: boolean;
  image: string;
}

export interface FlashDiscovery {
  active: FlashEvent | null;
  events: FlashEvent[];
}
