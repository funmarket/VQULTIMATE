import { supabase } from '@/lib/supabase';
import type { DriftRoom, DriftPresence } from './types';
import { logModerationAction } from './moderation';

// Fallback canonical rooms metadata (strict visual & naming specification)
export const CANONICAL_WAVELENGTH_ROOMS: DriftRoom[] = [
  {
    id: 'chill',
    name: 'Chill Vibes',
    description: 'zero plans, maximum good energy. just exist together',
    color: 'bg-teal-400',
    banner_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Welcome to Chill Vibes! Keep it respectful, keep it anonymous, and enjoy the energy!'
  },
  {
    id: 'sweat',
    name: 'Sweat Vibes',
    description: 'gym, run, flow, or sport — let’s sweat the same wavelength',
    color: 'bg-red-400',
    banner_url: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Hydrate, push the pulse, and conquer today’s side quest!'
  },
  {
    id: 'lounge',
    name: 'Lounge Vibes',
    description: 'coffee shops, rooftops, vinyl & zero rush, pure cozy mode',
    color: 'bg-amber-400',
    banner_url: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Pour some slow drip and unwind under the golden hour skylight.'
  },
  {
    id: 'brain',
    name: 'Brain Vibes',
    description: 'deep talks, wild ideas, 3am theories, brainrot besties welcome',
    color: 'bg-purple-400',
    banner_url: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'What is your craziest district theory? Open floor for wild thinkers.'
  },
  {
    id: 'sunset',
    name: 'Sunset Vibes',
    description: 'golden hour walks, rooftop sits, chasing that orange sky glow',
    color: 'bg-orange-400',
    banner_url: 'https://images.unsplash.com/photo-1495616811223-4d98c6e9c869?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Catch the twilight rays from Carthage cliffs to Sidi Bou Said.'
  },
  {
    id: 'mellow',
    name: 'Mellow Vibes',
    description: 'slow mornings, soft playlists, doing nothing but feeling everything',
    color: 'bg-cyan-400',
    banner_url: 'https://images.unsplash.com/photo-1470246973918-29a93221c455?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Soft lo-fi beats, warm herbal infusion, and peaceful quiet.'
  },
  {
    id: 'echo',
    name: 'Echo Vibes',
    description: 'instant click, same frequency, we just get each other',
    color: 'bg-emerald-400',
    banner_url: 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'When frequency matches, distance disappears.'
  },
  {
    id: 'zen',
    name: 'Zen Vibes',
    description: 'breathwork, nature reset, calm your chaos together',
    color: 'bg-green-400',
    banner_url: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Inhale stillness, exhale distortion. Reset your inner frequency.'
  },
  {
    id: 'groove',
    name: 'Groove Vibes',
    description: 'music, dance, kitchen concerts — let’s move to the same beat',
    color: 'bg-pink-400',
    banner_url: 'https://images.unsplash.com/photo-1492684223066-81342ee5ff30?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Drop your current track ID or synth melody!'
  },
  {
    id: 'pixel',
    name: 'Pixel Vibes',
    description: 'gaming sessions, late night streams, digital world twins',
    color: 'bg-indigo-400',
    banner_url: 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Retro consoles, neon rigs, and midnight speedruns.'
  },
  {
    id: 'quest',
    name: 'Quest Vibes',
    description: 'spontaneous adventures, hidden spots, real life side quests',
    color: 'bg-amber-500',
    banner_url: 'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'Active side quest: Find the hidden courtyard arch behind the souk.'
  },
  {
    id: 'wander',
    name: 'Wander',
    description: 'just wander away, get lost and lose yourself in an unplanned journey with no map',
    color: 'bg-teal-500',
    banner_url: 'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=1200&q=80',
    pinned_announcement: 'No map required. Follow the breeze and trust the drift.'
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
  try {
    const ninetySecAgo = new Date(Date.now() - 90 * 1000).toISOString();
    const { data, error } = await supabase
      .from('drift_room_presence')
      .select('*')
      .eq('room_id', roomId)
      .gt('last_heartbeat', ninetySecAgo)
      .order('last_heartbeat', { ascending: false })
      .limit(100);

    if (!error && data) {
      return data as DriftPresence[];
    }
  } catch (err) {
    console.warn('fetchRoomPresenceSouls warning:', err);
  }
  return [];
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
  const { data } = await supabase.from('drift_rooms').select('pinned_announcement').eq('id', roomId).maybeSingle();
  return data?.pinned_announcement ?? null;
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
  try {
    const upsertData: any = {
      room_id: roomId,
      user_id: userId,
      alias_id: aliasId,
      alias_handle: aliasHandle,
      avatar_color: avatarColor,
      last_heartbeat: new Date().toISOString()
    };
    await supabase
      .from('drift_room_presence')
      .upsert(upsertData, { onConflict: 'room_id,user_id' });
  } catch (err) {
    console.warn('recordRoomPresence error:', err);
  }
}

export async function leaveRoomPresence(roomId: string, userId: string): Promise<void> {
  if (!roomId || !userId) return;
  try {
    await supabase
      .from('drift_room_presence')
      .delete()
      .eq('room_id', roomId)
      .eq('user_id', userId);
  } catch (err) {
    console.warn('leaveRoomPresence error:', err);
  }
}

// App Admin Pinning & Unpinning (Specific Room OR Across All 12 Rooms)
export async function updateRoomAnnouncement(payload: {
  roomId?: string;
  announcement: string | null;
  moderatorUserId: string;
  scope: 'room' | 'all';
}): Promise<{ success: boolean; error?: string }> {
  try {
    const isGlobal = payload.scope === 'all' || !payload.roomId || payload.roomId === 'all';

    // 1. Update database records in drift_rooms
    if (isGlobal) {
      await supabase
        .from('drift_rooms')
        .update({ pinned_announcement: payload.announcement });
    } else if (payload.roomId) {
      await supabase
        .from('drift_rooms')
        .update({ pinned_announcement: payload.announcement })
        .eq('id', payload.roomId);
    }

    // 2. Log moderation audit record
    await logModerationAction({
      roomId: isGlobal ? 'all' : (payload.roomId || 'all'),
      actionType: payload.announcement ? 'pin' : 'unpin',
      targetId: payload.announcement || 'cleared',
      reason: isGlobal ? 'Global announcement across all 12 rooms' : `Room announcement for ${payload.roomId}`,
      moderatorUserId: payload.moderatorUserId
    });

    // 3. Broadcast update over Realtime channel for instant multi-user synchronization
    try {
      const channel = supabase.channel('drift_announcements');
      channel.send({
        type: 'broadcast',
        event: 'pinned_announcement_updated',
        payload: {
          roomId: isGlobal ? 'all' : payload.roomId,
          announcement: payload.announcement,
          scope: payload.scope
        }
      });
    } catch (bcErr) {
      console.warn('Realtime announcement broadcast warning:', bcErr);
    }

    return { success: true };
  } catch (err: any) {
    console.warn('updateRoomAnnouncement error:', err);
    return { success: false, error: err?.message || 'Failed to update announcement' };
  }
}
