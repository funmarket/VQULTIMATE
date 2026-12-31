import { supabase } from '../../lib/supabase';
import { spreadOut } from '../../lib/requests';
import { VibeFlashEvent, CreateVibeFlashInput, VibeFlashCategory } from './types';
import { columnsFor, getAppIdMapper, toAuthId } from '../d01_auth';
import { fetchAllMeetups, setMeetupRsvp, subscribeToMeetupUpdates } from '../d10_activities';

import { fetchGatheringVenues, type GatheringVenue } from '../d05_places';
import { projectMeetupToFlash } from './meetupProjection';

const pointIsValid = (lat: unknown, lng: unknown): boolean =>
  typeof lat === 'number' && typeof lng === 'number' &&
  Number.isFinite(lat) && Number.isFinite(lng) &&
  lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;

function mapRowToVibeFlash(row: any, appId: (authId: string) => string, venue?: GatheringVenue): VibeFlashEvent {
  const photo = row.photo_url || undefined;
  const cat = (row.vibe_type || 'Secret Pop-up') as VibeFlashCategory;
  const cleanName = String(row.creator_name || 'Explorer').replace(/^@/, '');

  return {
    id: row.id,
    source: 'flash',
    kind: 'vibe_flash',
    place_id: row.place_id || undefined,
    place_name: venue?.name ?? row.venue_name,
    venue_name: venue?.name ?? row.venue_name,
    address: venue?.address ?? row.address ?? row.venue_name,
    title: row.title,
    description: row.description || '',
    category: cat,
    vibe_type: cat,
    creator_id: appId(row.creator_id),
    creator_handle: `@${cleanName}`,
    creator_name: cleanName,
    creator_avatar: row.creator_avatar || '⚡',
    lat: row.place_id ? venue?.lat ?? null : pointIsValid(row.lat, row.lng) ? row.lat : null,
    lng: row.place_id ? venue?.lng ?? null : pointIsValid(row.lat, row.lng) ? row.lng : null,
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

async function projectFlashes(rows: any[]): Promise<VibeFlashEvent[]> {
  const [appId, venues] = await Promise.all([getAppIdMapper(), fetchGatheringVenues(rows.map(row => row.place_id))]);
  return rows.map(row => mapRowToVibeFlash(row, appId, venues.get(row.place_id)));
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

    if (error || !data) throw error ?? new Error('Flashes unavailable');
    return projectFlashes(data);
  } catch (error) {
    throw error;
  }
}

/**
 * Fetch active Vibe Flashes + any Venue Meetup starting within <= 60 minutes or LIVE NOW
 */
export async function fetchActiveVibeFlashes(
  _coords?: { lat: number; lng: number }
): Promise<{ items: VibeFlashEvent[]; unavailableSources: VibeFlashEvent['source'][] }> {
  const [flashRead, meetupRead] = await Promise.allSettled([
    fetchRawVibeFlashes(),
    fetchAllMeetups(),
  ]);
  const flashes = flashRead.status === 'fulfilled' ? flashRead.value : [];
  const meetups = meetupRead.status === 'fulfilled' ? meetupRead.value : [];
  const unavailableSources: VibeFlashEvent['source'][] = [];
  if(flashRead.status==='rejected')unavailableSources.push('flash');
  if(meetupRead.status==='rejected')unavailableSources.push('meetup');

  const nowMs = Date.now();
  const sixtyMinsFromNowMs = nowMs + 60 * 60 * 1000;

  const urgentMeetups: VibeFlashEvent[] = meetups
    .filter((m) => {
      const startMs = new Date(m.starts_at).getTime();
      return startMs <= sixtyMinsFromNowMs && new Date(m.expires_at).getTime() > nowMs;
    })
    .map(projectMeetupToFlash);

  return { items: [...flashes, ...urgentMeetups].sort(
    (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
  ), unavailableSources };
}

export async function createVibeFlash(
  input: CreateVibeFlashInput
): Promise<{ success: boolean; flash?: VibeFlashEvent; error?: string }> {
  try {
    const { data: auth } = await supabase.auth.getUser();
    const creatorId = auth.user?.id;
    if (!creatorId) return { success: false, error: 'Sign in to publish a Vibe Flash.' };
    const expected = await toAuthId(input.creatorId);
    if (expected !== creatorId) return { success: false, error: 'Account changed.' };
    const venue = input.placeId ? (await fetchGatheringVenues([input.placeId])).get(input.placeId) : undefined;
    if (input.placeId && !venue) return { success: false, error: 'Venue unavailable.' };
    if (!venue && !pointIsValid(input.lat, input.lng)) return { success: false, error: 'Confirm a real public venue point.' };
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
    const placeName = (venue?.name || input.placeName || input.venueName || '').trim();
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
      address: venue?.address ?? input.address ?? null,
      title: input.title.trim(),
      description: input.description.trim(),
      vibe_type: category,
      creator_id: creatorId,
      creator_name: creatorName,
      creator_avatar: input.creatorAvatar || null,
      lat: venue?.lat ?? input.lat,
      lng: venue?.lng ?? input.lng,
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

    const [created] = await projectFlashes([data]);
    emitFlashesUpdated();
    return { success: true, flash: created };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating Vibe Flash' };
  }
}

export const createVibeFlashEvent = createVibeFlash;

export type FlashRsvpStatus = 'interested' | 'going' | 'none';
export type FlashRsvpResult =
  | { success: true; isInterested: boolean; isGoing: boolean; interestedCount: number; goingCount: number }
  | { success: false; error: string };

export async function setVibeFlashRsvp(flashId: string, userId: string, status: FlashRsvpStatus): Promise<FlashRsvpResult> {
  try {
    if (flashId.startsWith('meetup_')) {
      if (status === 'interested') return { success: false, error: 'Meetups support Join and Leave only.' };
      const res = await setMeetupRsvp(flashId.slice(7), userId, status === 'going');
      if (!res.success) return res;
      return { success: true, isInterested: false, isGoing: res.isAttending, interestedCount: 0, goingCount: res.attendeeCount };
    }
    const actor = await toAuthId(userId);
    const { data: session } = await supabase.auth.getSession();
    if (!actor || session.session?.user.id !== actor) return { success: false, error: 'Account changed.' };
    const { data, error } = await supabase.rpc('rpc_set_vibe_flash_rsvp', {
      p_flash_id: flashId, p_actor: actor, p_status: status,
    });
    const { data: after } = await supabase.auth.getSession();
    if (after.session?.user.id !== actor) return { success: false, error: 'Account changed.' };
    if (error || !data?.success || !['none','going','interested'].includes(data.status) ||
        !Number.isInteger(data.interested_count) || !Number.isInteger(data.going_count)) {
      return { success: false, error: error?.message || data?.error || 'RSVP result unavailable. Retry the same choice.' };
    }
    emitFlashesUpdated();
    return { success: true, isInterested: data.status === 'interested', isGoing: data.status === 'going',
      interestedCount: data.interested_count, goingCount: data.going_count };
  } catch (err: any) {
    return { success: false, error: err?.message || 'RSVP unavailable.' };
  }
}

let listeners = 0;

export function subscribeToVibeFlashes(callback: () => void): () => void {
  const handler = () => callback();
  if (typeof window !== 'undefined') {
    window.addEventListener('vibequest:flashes-updated', handler);
    
  }

  const live = spreadOut(callback);
  const stopMeetups = subscribeToMeetupUpdates(live.trigger);
  // One name per listener: realtime reuses a channel by name, and adding to a subscribed one throws.
  const channel = supabase
    .channel(`public:vibe_flash_events_realtime:${++listeners}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'vibe_flash_events' }, live.trigger)
    .subscribe();

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('vibequest:flashes-updated', handler);
      
    }
    stopMeetups();
    live.cancel();
    supabase.removeChannel(channel);
  };
}
