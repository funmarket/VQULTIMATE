import { supabase } from '../../lib/supabase';
import { spreadOut } from '../../lib/requests';
import { columnsFor, getAppIdMapper, toAuthId } from '../d01_auth';
import { PlaceMeetup, CreateMeetupInput } from './types';

function mapRowToMeetup(row: any, appId: (authId: string) => string): PlaceMeetup {
  const creatorId = appId(row.host_user_id);
  const cleanName = String(row.host_name || 'Explorer').replace(/^@/, '');
  const photo = row.photo_url || undefined;

  return {
    id: row.id,
    place_id: row.place_id,
    place_name: row.place_title,
    place_title: row.place_title,
    place_address: row.place_address || '',
    place_category: row.place_category || 'Spots',
    creator_id: creatorId,
    creator_handle: `@${cleanName}`,
    creator_avatar: row.host_avatar || undefined,
    host_user_id: creatorId,
    host_name: cleanName,
    host_avatar: row.host_avatar || undefined,
    title: row.title,
    description: row.description || '',
    starts_at: row.starts_at,
    scheduled_at: row.starts_at,
    max_attendees: Number(row.max_capacity),
    // Visitors get the number going, not who: nameless entries keep the count right on every screen.
    attendee_ids: row.attendee_ids ? row.attendee_ids.map(appId) : new Array(row.attendee_count ?? 0).fill(''),
    attendee_handles: [],
    photo_url: photo,
    photoUrl: photo,
    created_at: row.created_at,
  };
}

const VISITOR_COLUMNS = 'id,place_id,place_title,place_address,place_category,lat,lng,host_user_id,host_name,host_avatar,title,description,photo_url,starts_at,expires_at,max_capacity,attendee_count,created_at';

function emitMeetupsUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vibequest:meetups-updated'));
  }
}

export async function fetchAllMeetups(): Promise<PlaceMeetup[]> {
  try {
    const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('place_meetups')
      .select(await columnsFor(VISITOR_COLUMNS))
      .gte('starts_at', cutoff)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) return [];
    const appId = await getAppIdMapper();
    return data.map(row => mapRowToMeetup(row, appId));
  } catch {
    return [];
  }
}

export async function fetchMeetupsByPlaceId(placeId: string): Promise<PlaceMeetup[]> {
  if (!placeId) return [];
  try {
    const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('place_meetups')
      .select(await columnsFor(VISITOR_COLUMNS))
      .eq('place_id', placeId)
      .gte('starts_at', cutoff)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) return [];
    const appId = await getAppIdMapper();
    return data.map(row => mapRowToMeetup(row, appId));
  } catch {
    return [];
  }
}

export const fetchPlaceMeetups = fetchMeetupsByPlaceId;

export async function fetchMeetupsByUser(userId: string): Promise<PlaceMeetup[]> {
  const authId = await toAuthId(userId);
  if (!authId) return [];
  const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
  const { data, error } = await supabase
    .from('place_meetups')
    .select('*')
    .or(`host_user_id.eq.${authId},attendee_ids.cs.{${authId}}`)
    .gte('starts_at', cutoff)
    .order('starts_at', { ascending: true })
    .limit(50);
  if (error || !data) return [];
  const appId = await getAppIdMapper();
  return data.map(row => mapRowToMeetup(row, appId));
}

export async function createPlaceMeetup(
  input: CreateMeetupInput
): Promise<{ success: boolean; meetup?: PlaceMeetup; error?: string }> {
  try {
    let resolvedPhotoUrl = input.photoUrl || input.photo_url;
    const { data: auth } = await supabase.auth.getUser();
    const creatorId = auth.user?.id;
    if (!creatorId) return { success: false, error: 'Sign in to organize a meetup.' };
    const hostName = (input.creatorHandle || input.hostName || 'Explorer').replace(/^@/, '');
    const placeName = input.placeName || input.placeTitle || 'Secret Spot';

    if (input.photoFile) {
      const ext = (input.photoFile.name.split('.').pop() || 'jpg').replace(/[^a-zA-Z0-9]/g, '');
      const path = `meetups/${input.placeId}/${creatorId}_${Date.now()}.${ext}`;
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
        const path = `meetups/${input.placeId}/${creatorId}_${Date.now()}.jpg`;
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

    const startsAtIso =
      input.startsAt || input.scheduledAt || new Date(Date.now() + 30 * 60000).toISOString();

    const payload = {
      place_id: input.placeId,
      place_title: placeName,
      place_address: input.placeAddress || null,
      place_category: input.placeCategory || null,
      host_user_id: creatorId,
      host_name: hostName,
      host_avatar: input.creatorAvatar || input.hostAvatar || null,
      title: input.title.trim(),
      description: (input.description || '').trim(),
      starts_at: startsAtIso,
      expires_at: new Date(new Date(startsAtIso).getTime() + 2 * 3600 * 1000).toISOString(),
      max_capacity: input.maxAttendees || 8,
      attendee_ids: [creatorId],
      photo_url: resolvedPhotoUrl || null,
    };

    const { data, error } = await supabase
      .from('place_meetups')
      .insert(payload)
      .select(await columnsFor(VISITOR_COLUMNS))
      .single();

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to create meetup in Supabase' };
    }

    const created = mapRowToMeetup(data, await getAppIdMapper());
    emitMeetupsUpdated();
    return { success: true, meetup: created };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating meetup' };
  }
}

export async function toggleMeetupRsvp(
  meetupId: string,
  _userId: string,
  _userHandle?: string
): Promise<{
  success: boolean;
  isAttending: boolean;
  attendeesCount: number;
  attendeeCount: number;
  error?: string;
}> {
  try {
    const { data, error } = await supabase.rpc('rpc_toggle_meetup_rsvp', {
      p_meetup_id: meetupId,
    });

    if (error || !data?.success) {
      return {
        success: false,
        isAttending: false,
        attendeesCount: 0,
        attendeeCount: 0,
        error: error?.message || data?.error,
      };
    }

    const count = Number(data?.attendee_count || 0);
    emitMeetupsUpdated();
    return {
      success: true,
      isAttending: Boolean(data.is_attending),
      attendeesCount: count,
      attendeeCount: count,
    };
  } catch (err: any) {
    return {
      success: false,
      isAttending: false,
      attendeesCount: 0,
      attendeeCount: 0,
      error: err?.message,
    };
  }
}

let listeners = 0;

export function subscribeToMeetupUpdates(callback: () => void): () => void {
  const handler = () => callback();
  if (typeof window !== 'undefined') {
    window.addEventListener('vibequest:meetups-updated', handler);
  }
  const live = spreadOut(callback);
  // One name per listener: realtime reuses a channel by name, and adding to a subscribed one throws.
  const channel = supabase
    .channel(`public:place_meetups_realtime:${++listeners}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'place_meetups' }, live.trigger)
    .subscribe();

  return () => {
    if (typeof window !== 'undefined') {
      window.removeEventListener('vibequest:meetups-updated', handler);
    }
    live.cancel();
    supabase.removeChannel(channel);
  };
}
