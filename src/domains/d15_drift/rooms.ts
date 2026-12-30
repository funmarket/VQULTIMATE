import { supabase } from '@/lib/supabase';
import type { DriftRoom, DriftPresence } from './types';

// Fallback canonical rooms metadata (strict visual & naming specification)
export const CANONICAL_WAVELENGTH_ROOMS: DriftRoom[] = [
  {
    id: 'chill',
    name: 'Chill Vibes',
    description: 'zero plans, maximum good energy. just exist together',
    color: 'bg-teal-400',
    banner_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'sweat',
    name: 'Sweat Vibes',
    description: 'gym, run, flow, or sport — let’s sweat the same wavelength',
    color: 'bg-red-400',
    banner_url: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'lounge',
    name: 'Lounge Vibes',
    description: 'coffee shops, rooftops, vinyl & zero rush, pure cozy mode',
    color: 'bg-amber-400',
    banner_url: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'brain',
    name: 'Brain Vibes',
    description: 'deep talks, wild ideas, 3am theories, brainrot besties welcome',
    color: 'bg-purple-400',
    banner_url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'sunset',
    name: 'Sunset Vibes',
    description: 'golden hour walks, rooftop sits, chasing that orange sky glow',
    color: 'bg-orange-400',
    banner_url: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'mellow',
    name: 'Mellow Vibes',
    description: 'slow mornings, soft playlists, doing nothing but feeling everything',
    color: 'bg-cyan-400',
    banner_url: 'https://images.unsplash.com/photo-1470246973918-29a93221c455?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'echo',
    name: 'Echo Vibes',
    description: 'instant click, same frequency, we just get each other',
    color: 'bg-emerald-400',
    banner_url: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'zen',
    name: 'Zen Vibes',
    description: 'breathwork, nature reset, calm your chaos together',
    color: 'bg-green-400',
    banner_url: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'groove',
    name: 'Groove Vibes',
    description: 'music, dance, kitchen concerts — let’s move to the same beat',
    color: 'bg-pink-400',
    banner_url: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'pixel',
    name: 'Pixel Vibes',
    description: 'gaming sessions, late night streams, digital world twins',
    color: 'bg-indigo-400',
    banner_url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'quest',
    name: 'Quest Vibes',
    description: 'spontaneous adventures, hidden spots, real life side quests',
    color: 'bg-amber-500',
    banner_url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80'
  },
  {
    id: 'wander',
    name: 'Wander',
    description: 'just wander away, get lost and lose yourself in an unplanned journey with no map',
    color: 'bg-teal-500',
    banner_url: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=1200&q=80'
  }
];

// Fetch Drift Rooms
export async function fetchDriftRooms(): Promise<DriftRoom[]> {
  try {
    const { data, error } = await supabase
      .from('drift_rooms')
      .select('*')
      .order('id', { ascending: true })
      .limit(50);

    if (!error && data && data.length > 0) {
      return data as DriftRoom[];
    }
  } catch (err) {
    console.warn('fetchDriftRooms warning, falling back to canonical:', err);
  }
  return CANONICAL_WAVELENGTH_ROOMS;
}

// Room Presence & Active Souls
export async function fetchRoomPresenceSouls(roomId: string): Promise<DriftPresence[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'presence', p_room: roomId });
  return error || !data ? [] : data as DriftPresence[];
}

/** How many people are in each room right now, in one request. */
export async function fetchRoomSoulCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('vq_drift_room_counts');
  if (error) {
    console.warn('Drift room counts unavailable:', error.message);
    return {};
  }
  return Object.fromEntries((data as { room_id: string; souls: number }[]).map(row => [row.room_id, Number(row.souls)]));
}

export async function fetchRoomAnnouncement(roomId: string): Promise<string | null> {
  const { data, error } = await supabase.from('drift_rooms').select('pinned_announcement').eq('id', roomId).maybeSingle();
  if (error || !data) throw new Error('Could not load the saved announcement.');
  return data.pinned_announcement ?? null;
}

/** Database events invalidate the saved room value; never trust event text. */
export function subscribeRoomAnnouncement(roomId: string, invalidate: () => void): () => void {
  const channel = supabase.channel('drift-room-announcement-' + roomId)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'drift_rooms', filter: 'id=eq.' + roomId }, invalidate)
    .subscribe(status => { if (status === 'SUBSCRIBED') invalidate(); });
  return () => { void supabase.removeChannel(channel); };
}

export async function recordRoomPresence(
  roomId: string,
  userId: string,
  aliasId: string | undefined,
  aliasHandle: string,
  avatarColor: string = '#14b8a6',
  gender?: 'M' | 'F' | null
): Promise<void> {
  if (!roomId || !userId) return;
  await supabase.rpc('rpc_drift_write', { p_action: 'presence', p_data: { room_id: roomId, expected_actor: userId } });
}
export async function leaveRoomPresence(roomId: string, userId: string): Promise<void> {
  if (!roomId || !userId) return;
  await supabase.rpc('rpc_drift_write', { p_action: 'leave', p_data: { room_id: roomId, expected_actor: userId } });
}

// The server authorizes, saves and audits room/global changes atomically.
export async function updateRoomAnnouncement(payload: {
  roomId: string;
  announcement: string | null;
  scope: 'room' | 'all';
}): Promise<{ success: true; announcement: string | null; updatedCount: number } | { success: false; error: string }> {
  try {
    const { data, error } = await supabase.rpc('rpc_drift_set_announcement', {
      p_room_id: payload.roomId,
      p_scope: payload.scope,
      p_announcement: payload.announcement
    });
    if (error || !data || !Number.isInteger(data.updated_count) || data.updated_count < 1
      || (payload.scope === 'room' && data.updated_count !== 1)
      || (data.announcement !== null && typeof data.announcement !== 'string')) {
      return { success: false, error: 'Announcement was not saved. Please try again.' };
    }
    return { success: true, announcement: data.announcement, updatedCount: data.updated_count };
  } catch {
    return { success: false, error: 'Announcement was not saved. Please try again.' };
  }
}

/** Realtime transports a scope and revision only. Authorization is rechecked by every read. */
export function subscribeDriftInvalidation(scope: string, invalidate: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    if (timer !== undefined) return;
    timer = setTimeout(() => { timer=undefined; invalidate(); }, 100);
  };
  const channel = supabase.channel('drift-signal-' + crypto.randomUUID())
    .on('postgres_changes', {event:'INSERT',schema:'public',table:'drift_read_signals',filter:'scope=eq.'+scope},schedule)
    .on('postgres_changes', {event:'UPDATE',schema:'public',table:'drift_read_signals',filter:'scope=eq.'+scope},schedule)
    .subscribe(status => { if (status==='SUBSCRIBED') schedule(); });
  return () => { if (timer!==undefined) clearTimeout(timer); void supabase.removeChannel(channel); };
}
