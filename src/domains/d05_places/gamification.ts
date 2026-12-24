import { supabase } from '../../lib/supabase';
import { toAuthId } from '../d01_auth';

export type BadgeId = 'caffeine_fiend' | 'gourmet_scout' | 'night_mayor' | 'culture_vulture' | 'vibe_vanguard';

export interface PlaceBadge {
  id: BadgeId;
  icon: string;
  unlocked: boolean;
  progress: number;
  target: number;
}

export interface PlaceStanding {
  /** Most mayor points from check-ins here; null while nobody has checked in. */
  mayor: { name: string; points: number } | null;
  badges: PlaceBadge[];
}

const ICONS: Record<BadgeId, string> = {
  caffeine_fiend: '☕',
  gourmet_scout: '🍽️',
  night_mayor: '🦉',
  culture_vulture: '🎨',
  vibe_vanguard: '⚡'
};

/** The mayor of a place and the reader's own badges, both counted by the server. Throws when the server cannot answer. */
export async function fetchPlaceStanding(placeId: string, userId?: string): Promise<PlaceStanding> {
  const { data, error } = await supabase.rpc('rpc_get_venue_mayor_and_badges', {
    p_place_id: placeId,
    p_user_id: userId ? await toAuthId(userId) : null
  });
  if (error || !data?.badges) throw error ?? new Error('Invalid mayor response');

  return {
    mayor: data.mayor ? { name: String(data.mayor.name || '').replace(/^@/, ''), points: Number(data.mayor.points) } : null,
    badges: (Object.keys(ICONS) as BadgeId[]).filter(id => data.badges[id]).map(id => ({
      id,
      icon: ICONS[id],
      unlocked: Boolean(data.badges[id].unlocked),
      progress: Number(data.badges[id].progress),
      target: Number(data.badges[id].target)
    }))
  };
}
