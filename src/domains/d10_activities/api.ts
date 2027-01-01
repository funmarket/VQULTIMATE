import { supabase } from '../../lib/supabase';
import { spreadOut } from '../../lib/requests';
import { columnsFor, getAppIdMapper, toAuthId } from '../d01_auth';
import { PlaceMeetup, CreateMeetupInput } from './types';
import { publishMediaIntent, selectedImage, acknowledgeMediaIntent, recoverMediaIntent, cancelMediaIntent } from '../d13_media';
import { fetchGatheringVenues, type GatheringVenue } from '../d05_places';

function mapRowToMeetup(row: any, appId: (authId: string) => string, venue?: GatheringVenue): PlaceMeetup {
  const creatorId = appId(row.host_user_id);
  const cleanName = String(row.host_name || 'Explorer').replace(/^@/, '');
  const photo = row.photo_url || undefined;

  return {
    id: row.id,
    place_id: row.place_id,
    place_name: venue?.name ?? row.place_title,
    place_title: venue?.name ?? row.place_title,
    place_address: venue?.address ?? row.place_address ?? '',
    place_category: venue?.category ?? row.place_category ?? 'Spots',
    lat: venue?.lat ?? null,
    lng: venue?.lng ?? null,
    expires_at: row.expires_at,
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

async function projectMeetups(rows: any[]): Promise<PlaceMeetup[]> {
  const [appId, venues] = await Promise.all([getAppIdMapper(), fetchGatheringVenues(rows.map(row => row.place_id))]);
  return rows.map(row => mapRowToMeetup(row, appId, venues.get(row.place_id)));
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
      .or(`expires_at.gt.${new Date().toISOString()},starts_at.gte.${cutoff}`)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) throw error ?? new Error('Meetups unavailable');
    return projectMeetups(data);
  } catch (error) {
    throw error;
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
      .or(`expires_at.gt.${new Date().toISOString()},starts_at.gte.${cutoff}`)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) throw error ?? new Error('Meetups unavailable');
    return projectMeetups(data);
  } catch (error) {
    throw error;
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
    .or(`expires_at.gt.${new Date().toISOString()},starts_at.gte.${cutoff}`)
    .order('starts_at', { ascending: true })
    .limit(50);
  if (error || !data) throw error ?? new Error('Meetups unavailable');
  return projectMeetups(data);
}

export async function createPlaceMeetup(
  input: CreateMeetupInput
): Promise<{ success: boolean; meetup?: PlaceMeetup; error?: string }> {
  try {
    const resolvedPhotoUrl = input.photoUrl || input.photo_url;
    const { data: auth } = await supabase.auth.getUser();
    const creatorId = auth.user?.id;
    if (!creatorId) return { success: false, error: 'Sign in to organize a meetup.' };
    const hostName = (input.creatorHandle || input.hostName || 'Explorer').replace(/^@/, '');
    const expected = await toAuthId(input.creatorId || input.hostUserId || '');
    if (expected !== creatorId) return { success: false, error: 'Account changed.' };
    const venue = (await fetchGatheringVenues([input.placeId])).get(input.placeId);
    if (!venue) return { success: false, error: 'Venue unavailable.' };

    const photo = await selectedImage(input.photoFile, resolvedPhotoUrl);

    const startsAtIso =
      input.startsAt || input.scheduledAt || new Date(Date.now() + 30 * 60000).toISOString();

    const payload = {
      place_id: input.placeId,
      place_title: venue.name,
      place_address: venue.address,
      place_category: venue.category,
      lat: venue.lat, lng: venue.lng,
      host_user_id: creatorId,
      host_name: hostName,
      host_avatar: input.creatorAvatar || input.hostAvatar || null,
      title: input.title.trim(),
      description: (input.description || '').trim(),
      starts_at: startsAtIso,
      expires_at: new Date(new Date(startsAtIso).getTime() + 2 * 3600 * 1000).toISOString(),
      max_capacity: input.maxAttendees || 8,
      attendee_ids: [creatorId],
      photo_url: photo ? null : resolvedPhotoUrl || null,
    };

    let data: any;
    if (photo) {
      data = await publishMediaIntent(creatorId,'meetup',input.placeId,payload,photo,!!input.isLiveCheckin || !input.startsAt && !input.scheduledAt);
    } else {
      const result = await supabase.from('place_meetups').insert(payload).select(await columnsFor(VISITOR_COLUMNS)).single();
      if (result.error || !result.data) return { success:false, error:result.error?.message || 'Failed to create meetup in Supabase' };
      data = result.data;
    }
    if ((await supabase.auth.getSession()).data.session?.user.id !== creatorId) return {success:false,error:'Account changed.'};

    const [created] = await projectMeetups([data]);
    emitMeetupsUpdated();
    return { success: true, meetup: created };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Unexpected error creating meetup' };
  }
}

export type MeetupRsvpResult =
  | { success: true; isAttending: boolean; attendeesCount: number; attendeeCount: number }
  | { success: false; error: string };

export async function setMeetupRsvp(meetupId: string, userId: string, attending: boolean): Promise<MeetupRsvpResult> {
  try {
    const actor = await toAuthId(userId);
    const { data: session } = await supabase.auth.getSession();
    if (!actor || session.session?.user.id !== actor) return { success: false, error: 'Account changed.' };
    const { data, error } = await supabase.rpc('rpc_set_meetup_rsvp', {
      p_meetup_id: meetupId, p_actor: actor, p_attending: attending,
    });
    const { data: after } = await supabase.auth.getSession();
    if (after.session?.user.id !== actor) return { success: false, error: 'Account changed.' };
    if (error || !data?.success || typeof data.is_attending !== 'boolean' || !Number.isInteger(data.attendee_count)) {
      return { success: false, error: error?.message || data?.error || 'Attendance result unavailable. Retry the same choice.' };
    }
    emitMeetupsUpdated();
    return { success: true, isAttending: data.is_attending, attendeesCount: data.attendee_count, attendeeCount: data.attendee_count };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Attendance unavailable.' };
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

export async function recoverMeetupPublication(profileId:string,placeId:string){
 const actor=await toAuthId(profileId);if(!actor)return null;
 const data=await recoverMediaIntent(actor,'meetup',placeId);
 if(!data)return null;
 const [created]=await projectMeetups([data]);emitMeetupsUpdated();return created;
}
export async function acknowledgeMeetupPublication(profileId:string,placeId:string){
 const actor=await toAuthId(profileId);if(actor&&(await supabase.auth.getSession()).data.session?.user.id===actor)acknowledgeMediaIntent(actor,'meetup',placeId);
}
export async function cancelMeetupPublication(profileId:string,placeId:string){
 const actor=await toAuthId(profileId);if(actor)await cancelMediaIntent(actor,'meetup',placeId);
}
