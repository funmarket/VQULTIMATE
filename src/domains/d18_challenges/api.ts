import { supabase } from '../../lib/supabase';
import { spreadOut } from '../../lib/requests';
import { VibeFlashEvent, CreateVibeFlashInput, VibeFlashCategory } from './types';
import { columnsFor, getAppIdMapper } from '../d01_auth';
import { fetchAllMeetups, toggleMeetupRsvp } from '../d10_activities';

function mapRowToVibeFlash(row: any, appId: (authId: string) => string): VibeFlashEvent {
  const photo = row.photo_url || undefined;
  const cat = (row.vibe_type || 'Secret Pop-up') as VibeFlashCategory;
  const cleanName = String(row.creator_name || 'Explorer').replace(/^@/, '');

  return {
    id: row.id,
    source: 'flash',
    kind: 'vibe_flash',
    place_id: row.place_id || undefined,
    place_name: row.venue_name,
    venue_name: row.venue_name,
    address: row.address || row.venue_name,
    title: row.title,
    description: row.description || '',
    category: cat,
    vibe_type: cat,
    creator_id: appId(row.creator_id),
    creator_handle: `@${cleanName}`,
    creator_name: cleanName,
    creator_avatar: row.creator_avatar || '⚡',
    lat: Number(row.lat),
    lng: Number(row.lng),
    starts_at: row.starts_at,
    expires_at: row.expires_at,
    vq_bounty: 0,
    entry_type: row.entry_type || 'Free',
    entry_price_tnd: row.entry_price_tnd || undefined,
    max_capacity: Number(row.max_capacity),
    // Visitors get the numbers, not who.
    interested_ids: row.interested_ids ? row.interested_ids.map(appId) : new Array(row.interested_count ?? 0).fill(''),
    going_ids: row.going_ids ? row.going_ids.map(appId) : new Array(row.going_count ?? 0).fill(''),
    claimed_ids: (row.claimed_reward_ids || []).map(appId),
    photo_url: photo,
    photoUrl: photo,
    photos: photo ? [photo] : [],
    created_at: row.created_at,
  };
}

const VISITOR_COLUMNS = 'id,title,description,vibe_type,place_id,venue_name,address,lat,lng,creator_id,creator_name,creator_avatar,photo_url,starts_at,expires_at,entry_type,entry_price_tnd,max_capacity,going_count,interested_count,created_at';

function emitFlashesUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vibequest:flashes-updated'));
  }
}

export async function fetchRawVibeFlashes(): Promise<VibeFlashEvent[]> {
  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('vibe_flash_events')
      .select(await columnsFor(VISITOR_COLUMNS))
      .gt('expires_at', nowIso)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) return [];
    const appId = await getAppIdMapper();
    return data.map(row => mapRowToVibeFlash(row, appId));
  } catch {
    return [];
  }
}

/**
 * Fetch active Vibe Flashes + any Venue Meetup starting within <= 60 minutes or LIVE NOW
 */
export async function fetchActiveVibeFlashes(
  _coords?: { lat: number; lng: number }
): Promise<VibeFlashEvent[]> {
  const [flashes, meetups] = await Promise.all([
    fetchRawVibeFlashes(),
    fetchAllMeetups(),
  ]);

  const nowMs = Date.now();
  const sixtyMinsFromNowMs = nowMs + 60 * 60 * 1000;
  const twoHoursAgoMs = nowMs - 2 * 60 * 60 * 1000;

  const urgentMeetups: VibeFlashEvent[] = meetups
    .filter((m) => {
      const startMs = new Date(m.starts_at).getTime();
      return startMs <= sixtyMinsFromNowMs && startMs >= twoHoursAgoMs;
    })
    .map((m) => {
      const startMs = new Date(m.starts_at).getTime();
      const expiresAt = new Date(startMs + 2 * 3600 * 1000).toISOString();
      const photo = m.photo_url || m.photoUrl;
      const cleanName = m.creator_handle.replace(/^@/, '');
      return {
        id: `meetup_${m.id}`,
        source: 'meetup',
        kind: 'meetup_flash',
        place_id: m.place_id,
        place_name: m.place_name,
        venue_name: m.place_name,
        address: m.place_address || m.place_name,
        title: m.title,
        description: m.description,
        category: 'Meetup',
        vibe_type: 'Meetup',
        creator_id: m.creator_id,
        creator_handle: m.creator_handle,
        creator_name: cleanName,
        creator_avatar: m.creator_avatar || '👥',
        lat: 36.8065,
        lng: 10.1815,
        starts_at: m.starts_at,
        expires_at: expiresAt,
        vq_bounty: 30,
        entry_type: 'Free',
        max_capacity: m.max_attendees || 12,
        // Visitors get the numbers, not who.
    interested_ids: [],
        going_ids: m.attendee_ids,
        claimed_ids: [],
        photo_url: photo,
        photoUrl: photo,
        photos: photo ? [photo] : [],
        created_at: m.created_at,
      };
    });

  return [...flashes, ...urgentMeetups].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  );
}

export async function createVibeFlash(
  input: CreateVibeFlashInput
): Promise<{ success: boolean; flash?: VibeFlashEvent; error?: string }> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const creatorId = auth.user?.id;
    if (!creatorId) return { success: false, error: 'Sign in to publish a Vibe Flash.' };
    let resolvedPhotoUrl = input.photoUrl || input.photo_url || input.photos?.[0];

    if (input.photoFile) {
      const ext = (input.photoFile.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
      const path = `vibe_flashes/${input.creatorId}_${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from('vibe-media')
        .upload(path, input.photoFile, { cacheControl: '3600', upsert: false });
      if (!uploadErr) {
        const { data: pub } = supabase.storage.from('vibe-media').getPublicUrl(path);
        resolvedPhotoUrl = pub?.publicUrl;
      }
    } else if (resolvedPhotoUrl && resolvedPhotoUrl.startsWith('data:image/')) {
      try {
        const res = await fetch(resolvedPhotoUrl);
        const blob = await res.blob();
        const path = `vibe_flashes/${input.creatorId}_${Date.now()}.jpg`;
        const { error: uploadErr } = await supabase.storage
          .from('vibe-media')
          .upload(path, blob, { contentType: blob.type || 'image/jpeg', upsert: false });
        if (!uploadErr) {
          const { data: pub } = supabase.storage.from('vibe-media').getPublicUrl(path);
          if (pub?.publicUrl) resolvedPhotoUrl = pub.publicUrl;
        }
      } catch {
        // Keep data URL if storage upload fails
      }
    }

    const creatorName = (input.creatorHandle || input.creatorName || 'Explorer').replace(/^@/, '');
    const placeName = (input.placeName || input.venueName || '').trim();
    if (!placeName) return { success: false, error: 'Add the venue name.' };
    const category = input.category || input.vibeType || 'Secret Pop-up';
    const startsAtIso = input.startsAt || new Date().toISOString();
    const durationMins = input.durationMinutes || 120;
    const expiresAtIso =
      input.expiresAt ||
      new Date(new Date(startsAtIso).getTime() + durationMins * 60000).toISOString();

    const payload = {
      place_id: input.placeId || null,
      venue_name: placeName,
      address: input.address || null,
      title: input.title.trim(),
      description: input.description.trim(),
      vibe_type: category,
      creator_id: creatorId,
      creator_name: creatorName,
      creator_avatar: input.creatorAvatar || null,
      lat: input.lat,
      lng: input.lng,
      starts_at: startsAtIso,
      expires_at: expiresAtIso,
      entry_type: input.entryType || 'Free',
      entry_price_tnd: input.entryPriceTnd || null,
      entry_rules: input.entryRules || null,
      parking_transport_notes: input.parkingTransportNotes || null,
      max_capacity: input.maxCapacity || 20,
      // No sponsor has paid anything in, so nothing is promised.
      vq_hunt_pool: 0,
      vq_reward_per_hunter: 0,
      going_ids: [creatorId],
      photo_url: resolvedPhotoUrl || null,
    };

    const { data, error } = await supabase
      .from('vibe_flash_events')
      .insert(payload)
      .select(await columnsFor(VISITOR_COLUMNS))
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to publish Vibe Flash' };
    }

    const created = mapRowToVibeFlash(data, await getAppIdMapper());
    emitFlashesUpdated();
    return { success: true, flash: created };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating Vibe Flash' };
  }
}

export const createVibeFlashEvent = createVibeFlash;

export async function toggleVibeFlashRsvp(
  flashId: string,
  userId: string,
  mode: 'interested' | 'going' = 'going',
  userHandle = '@VibeExplorer'
): Promise<{
  success: boolean;
  isInterested: boolean;
  isGoing: boolean;
  interestedCount: number;
  goingCount: number;
  error?: string;
}> {
  try {
    if (flashId.startsWith('meetup_')) {
      const rawMeetupId = flashId.replace(/^meetup_/, '');
      const res = await toggleMeetupRsvp(rawMeetupId, userId, userHandle);
      emitFlashesUpdated();
      return {
        success: res.success,
        isInterested: false,
        isGoing: res.isAttending,
        interestedCount: 0,
        goingCount: res.attendeeCount,
        error: res.error,
      };
    }

    const { data, error } = await supabase.rpc('rpc_toggle_vibe_flash_rsvp', {
      p_flash_id: flashId,
      p_mode: mode,
    });

    if (error || !data?.success) {
      return {
        success: false,
        isInterested: false,
        isGoing: false,
        interestedCount: 0,
        goingCount: 0,
        error: error?.message || data?.error,
      };
    }

    emitFlashesUpdated();
    return {
      success: true,
      isInterested: data.status === 'interested',
      isGoing: data.status === 'going',
      interestedCount: Number(data?.interested_count || 0),
      goingCount: Number(data?.going_count || 0),
    };
  } catch (err: any) {
    return {
      success: false,
      isInterested: false,
      isGoing: false,
      interestedCount: 0,
      goingCount: 0,
      error: err?.message,
    };
  }
}

export async function toggleFlashInterested(flashId: string, userId: string) {
  return toggleVibeFlashRsvp(flashId, userId, 'interested');
}

export async function toggleFlashGoing(flashId: string, userId: string, userHandle?: string) {
  return toggleVibeFlashRsvp(flashId, userId, 'going', userHandle);
}

let listeners = 0;

export function subscribeToVibeFlashes(callback: () => void): () => void {
  const handler = () => callback();
  if (typeof window !== 'undefined') {
    window.addEventListener('vibequest:flashes-updated', handler);
    window.addEventListener('vibequest:meetups-updated', handler);
  }

  const live = spreadOut(callback);
  // One name per listener: realtime reuses a channel by name, and adding to a subscribed one throws.
  const channel = supabase
    .channel(`public:vibe_flash_events_realtime:${++listeners}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vibe_flash_events' }, live.trigger)
    .subscribe();

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('vibequest:flashes-updated', handler);
      window.removeEventListener('vibequest:meetups-updated', handler);
    }
    live.cancel();
    supabase.removeChannel(channel);
  };
}
