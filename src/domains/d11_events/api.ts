import { D11Read, FlashEvent, SuggestionCategory } from './types';

/** Legacy flash_events and flash_event_rsvps exist, but the official Events and
 * suggestion lifecycle has no authorized, complete read/write contract yet.
 * Keep the capability disabled until F13 provides that contract. */
export const D11_UNAVAILABLE = { status: 'unavailable', reason: 'Events unavailable' } as const;

export async function fetchActiveFlashEvent(): Promise<D11Read<FlashEvent | null>> {
  return D11_UNAVAILABLE;
}

export async function fetchFlashEvents(): Promise<D11Read<FlashEvent[]>> {
  return D11_UNAVAILABLE;
}

export async function createFlashEvent(_params: {
  title: string;
  description: string;
  place_id?: string | null;
  starts_at: string;
  ends_at: string;
  kind?: string;
  created_by?: string;
}): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Flash Event creation is unavailable. No event was created.' };
}

export async function submitVibeSuggestion(_params: {
  title: string;
  description: string;
  category: SuggestionCategory;
}): Promise<{ success: boolean; error?: string }> {
  return { success: false, error: 'Suggestion submissions are not available yet.' };
}
