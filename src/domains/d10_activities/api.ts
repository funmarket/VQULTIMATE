import { supabase } from '../../lib/supabase';
import { spreadOut, shareRequest, forgetRequests } from '../../lib/requests';
import { columnsFor, getAppIdMapper, toAuthId, beginProfileSession } from '../d01_auth';
import { PlaceMeetup, CreateMeetupInput } from './types';
import { publishMediaIntent, selectedImage, acknowledgeMediaIntent, recoverMediaIntent, cancelMediaIntent, publishActivityGallery, recoverActivityGallery, acknowledgeActivityGallery, cancelActivityGallery } from '../d13_media';
import { fetchGatheringVenues, type GatheringVenue } from '../d05_places';
import {gatheringPage,validGatheringCursor,GATHERING_PAGE_SIZE,type GatheringCursor,type GatheringPage,type GatheringPhase} from '../../lib/gatheringPagination';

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
    // Guests get explicit counts, not synthetic participant identifiers.
    attendee_ids: row.attendee_ids ? row.attendee_ids.map(appId) : [],
    attendee_handles: [],
    photo_url: photo,
    photoUrl: photo,
    created_at: row.created_at,
    category: row.activity_category || undefined,
    cancelled_at: row.cancelled_at || null,
    attendee_count: row.attendee_count ?? row.attendee_ids?.length ?? undefined,
    gallery_urls: row.gallery_urls?.length ? row.gallery_urls : (photo ? [photo] : []),
    is_live_checkin: Date.parse(row.starts_at)<=Date.now() && Date.parse(row.expires_at)>Date.now() && !row.cancelled_at,
  };
}

async function projectMeetups(rows: any[]): Promise<PlaceMeetup[]> {
  const [appId, venues, session] = await Promise.all([getAppIdMapper(), fetchGatheringVenues(rows.map(row => row.place_id)), supabase.auth.getSession()]);
  return rows.map(row => ({...mapRowToMeetup(row, appId, venues.get(row.place_id)),is_attending:!!session.data.session?.user.id && Array.isArray(row.attendee_ids) && row.attendee_ids.includes(session.data.session.user.id)}));
}

const VISITOR_COLUMNS = 'id,place_id,place_title,place_address,place_category,lat,lng,host_user_id,host_name,host_avatar,title,description,photo_url,starts_at,expires_at,max_capacity,attendee_count,created_at,activity_category,cancelled_at,gallery_urls';

export function invalidateActivityDiscovery(){forgetRequests('activity-feed:');}
function emitMeetupsUpdated() {
  invalidateActivityDiscovery();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('vibequest:meetups-updated'));
  }
}

/** All discovery and exact detail reads retain D10's existing RLS and column policy. */
async function readActor(profileId?:string|null){
 const actor=(await supabase.auth.getSession()).data.session?.user.id||null;
 if(profileId&&await toAuthId(profileId)!==actor)throw Error('Account changed.');
 return actor;
}
async function assertReadActor(actor:string|null){
 if(((await supabase.auth.getSession()).data.session?.user.id||null)!==actor)throw Error('Account changed.');
}
function guestProjection(rows:PlaceMeetup[],profileId?:string|null){
 return profileId===null?rows.map(row=>({...row,attendee_ids:[],is_attending:false})):rows;
}
/** Keyset pagination by actual schedule and stable identity, bounded independently of feed size. */
export async function fetchMeetupPage(options:{placeId?:string;phase?:GatheringPhase;cursor?:GatheringCursor|null;profileId?:string|null}={}):Promise<GatheringPage<PlaceMeetup>>{
 const {placeId,phase,cursor,profileId}=options;
 const actor=await readActor(profileId);
 if(cursor&&!validGatheringCursor(cursor))throw Error('Invalid activity cursor.');
 const now=new Date().toISOString();
 const key='activity-feed:'+JSON.stringify([actor,placeId||null,phase||null,cursor||null,profileId===null]);
 return shareRequest(key,1000,async()=>{
  let query=supabase.from('place_meetups').select(await columnsFor(VISITOR_COLUMNS)).is('cancelled_at',null).order('starts_at',{ascending:true}).order('id',{ascending:true}).limit(GATHERING_PAGE_SIZE+1);
  if(phase)query=query.gt('expires_at',now);
  else query=query.or(`expires_at.gt.${now},starts_at.gte.${new Date(Date.now()-4*3600*1000).toISOString()}`);
  if(placeId)query=query.eq('place_id',placeId);
  if(phase)query=phase==='live'?query.lte('starts_at',now):query.gt('starts_at',now);
  if(cursor)query=query.or(`starts_at.gt.${cursor.starts_at},and(starts_at.eq.${cursor.starts_at},id.gt.${cursor.id})`);
  const {data,error}=await query;
  if(error||!data)throw error||Error('Activities unavailable.');
  const raw=gatheringPage(data as unknown as GatheringCursor[]);
  const rows=guestProjection(await projectMeetups(raw.rows),profileId);await assertReadActor(actor);
  return {rows,next:raw.next};
 });
}
/** Resolve an exact canonical Activity ID under RLS, including a participant's closed history. */
export async function fetchMeetupById(id:string,profileId?:string|null):Promise<PlaceMeetup|null>{
 const actor=await readActor(profileId),now=new Date().toISOString();
 let query=supabase.from('place_meetups').select(await columnsFor(VISITOR_COLUMNS)).eq('id',id).limit(1);
 query=actor&&profileId!==null
  ?query.or(`and(cancelled_at.is.null,expires_at.gt.${now}),host_user_id.eq.${actor},attendee_ids.cs.{${actor}}`)
  :query.is('cancelled_at',null).gt('expires_at',now);
 const {data,error}=await query.maybeSingle();
 if(error)throw error;
 const rows=data?guestProjection(await projectMeetups([data]),profileId):[];
 await assertReadActor(actor);return rows[0]||null;
}

export async function fetchAllMeetups(): Promise<PlaceMeetup[]> {
 const actor=(await supabase.auth.getSession()).data.session?.user.id||'guest';
 return shareRequest('activity-feed:'+actor,1000,async()=>{
  try {
    const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('place_meetups')
      .select(await columnsFor(VISITOR_COLUMNS))
      .is('cancelled_at',null)
      .or(`expires_at.gt.${new Date().toISOString()},starts_at.gte.${cutoff}`)
      .order('starts_at', { ascending: true })
      .limit(200);

    if (error || !data) throw error ?? new Error('Meetups unavailable');
    const rows=await projectMeetups(data);
    if(((await supabase.auth.getSession()).data.session?.user.id||'guest')!==actor)throw Error('Account changed.');
    return rows;
  } catch (error) {
    throw error;
  }
 });
}

export async function fetchMeetupsByPlaceId(placeId: string): Promise<PlaceMeetup[]> {
  if (!placeId) return [];
  try {
    const cutoff = new Date(Date.now() - 4 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('place_meetups')
      .select(await columnsFor(VISITOR_COLUMNS))
      .eq('place_id', placeId)
      .is('cancelled_at',null)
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
    .is('cancelled_at',null)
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
    if(input.activityCategory && input.publicationScope) return createHomeActivity(input);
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
      expires_at: input.endsAt || new Date(new Date(startsAtIso).getTime() + 2 * 3600 * 1000).toISOString(),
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
  const live = spreadOut(()=>{forgetRequests('activity-feed:');callback();});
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

type ActivityDraft={id:string;signature:string;payload:Record<string,unknown>};
const draftKey=(actor:string,scope:string)=>'vq:a01:'+actor+':'+scope;
function readActivityDraft(actor:string,scope:string):ActivityDraft|null{
 try{return JSON.parse(localStorage.getItem(draftKey(actor,scope))||'null');}catch{return null;}
}
async function publicationRead(actor:string,id:string){
 const {data,error}=await supabase.from('place_meetups').select('*').eq('id',id).eq('host_user_id',actor).maybeSingle();
 if(error)throw error;return data;
}
/** Home Activity uses the existing D10 owner and R10 staged media, including all selected photos. */
async function createHomeActivity(input:CreateMeetupInput):Promise<{success:boolean;meetup?:PlaceMeetup;error?:string}>{
 const actor=await toAuthId(input.creatorId||input.hostUserId||'');
 if(!actor)return {success:false,error:'Sign in to create an activity.'};
 const scope=input.publicationScope!,guard=await beginProfileSession(actor);
 try{
  if(!input.startsAt||!input.endsAt||!input.maxAttendees||!input.activityCategory)throw new Error('Confirm the activity schedule and capacity.');
  const payload={place_id:input.placeId,title:input.title.trim(),description:(input.description||'').trim(),activity_category:input.activityCategory,starts_at:input.startsAt,expires_at:input.endsAt,max_capacity:input.maxAttendees};
  const previous=await recoverActivityPublication(input.creatorId||input.hostUserId||'',scope);
  await guard.assertCurrent();
  if(previous)return {success:true,meetup:previous};
  let row:any;
  if(input.photoFiles?.length){
   row=await publishActivityGallery(actor,scope,payload,input.photoFiles,!!input.isLiveCheckin);
  }else{
   const semantic={...payload,starts_at:input.isLiveCheckin?null:payload.starts_at};
   const signature=JSON.stringify(semantic);
   let draft=readActivityDraft(actor,scope);
   if(draft&&draft.signature!==signature)draft=null;
   draft=draft||{id:crypto.randomUUID(),signature,payload};
   localStorage.setItem(draftKey(actor,scope),JSON.stringify(draft));
   await guard.assertCurrent();
   const result=await supabase.rpc('a01_publish_activity',{p_actor:actor,p_id:draft.id,p_payload:draft.payload}).then(r=>r,error=>({data:null,error}));
   await guard.assertCurrent();
   row=result.data;
   if(result.error||!row){
    row=await publicationRead(actor,draft.id);
    await guard.assertCurrent();
    if(!row)throw result.error||new Error('Publication not confirmed. Retry the same activity.');
   }
  }
  const [meetup]=await projectMeetups([row]);await guard.assertCurrent();
  emitMeetupsUpdated();return {success:true,meetup};
 }catch(e:any){return {success:false,error:e?.message||'Activity unavailable.'};}finally{guard.dispose();}
}
export async function recoverActivityPublication(profileId:string,scope:string):Promise<PlaceMeetup|null>{
 const actor=await toAuthId(profileId);if(!actor)return null;
 const guard=await beginProfileSession(actor);
 try{
  const media=await recoverActivityGallery(actor,scope);
  const draft=readActivityDraft(actor,scope);
  const row=media||(draft?await publicationRead(actor,draft.id):null);
  await guard.assertCurrent();if(!row)return null;
  const [meetup]=await projectMeetups([row]);await guard.assertCurrent();
  return meetup;
 }finally{guard.dispose();}
}
export async function acknowledgeActivityPublication(profileId:string,scope:string){
 const actor=await toAuthId(profileId);
 if(actor&&(await supabase.auth.getSession()).data.session?.user.id===actor){
  acknowledgeActivityGallery(actor,scope);localStorage.removeItem(draftKey(actor,scope));
 }
}
export async function cancelActivityPublication(profileId:string,scope:string){
 const actor=await toAuthId(profileId);if(!actor)return;
 await cancelActivityGallery(actor,scope);
 // Do not drop the identity of an ambiguous text publication; resolve its saved row first.
 const draft=readActivityDraft(actor,scope);
 if(draft&&!await publicationRead(actor,draft.id))localStorage.removeItem(draftKey(actor,scope));
}
export async function fetchActivitySaves(profileId:string):Promise<Set<string>>{
 const actor=await toAuthId(profileId);if(!actor)throw Error('Account changed.');
 const guard=await beginProfileSession(actor);
 try{
  const ids=new Set<string>();
  for(let offset=0;;offset+=200){
   const {data,error}=await supabase.from('activity_saves').select('activity_id').eq('actor',actor).order('activity_id').range(offset,offset+199);
   await guard.assertCurrent();if(error||!data)throw error||Error('Saved activities unavailable.');
   data.forEach(row=>ids.add(row.activity_id));if(data.length<200)return ids;
  }
 }finally{guard.dispose();}
}
export async function setActivitySaved(profileId:string,id:string,desired:boolean){
 const actor=await toAuthId(profileId);if(!actor)throw Error('Account changed.');
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('a01_set_activity_saved',{p_actor:actor,p_id:id,p_saved:desired});
  await guard.assertCurrent();if(error||typeof data!=='boolean')throw error||Error('Saved activity unavailable.');
  return data;
 }finally{guard.dispose();}
}
export async function manageActivity(profileId:string,id:string,edit:{title:string;description:string;category:string;startsAt:string;endsAt:string;capacity:number}|null){
 const actor=await toAuthId(profileId);if(!actor)throw Error('Account changed.');
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('a01_manage_activity',{p_actor:actor,p_id:id,p_cancel:edit===null,p_title:edit?.title,p_description:edit?.description,p_category:edit?.category,p_start:edit?.startsAt,p_end:edit?.endsAt,p_capacity:edit?.capacity});
  if(error||!data)throw error||Error('Activity update not confirmed.');
  const [row]=await projectMeetups([data]);await guard.assertCurrent();emitMeetupsUpdated();return row;
 }finally{guard.dispose();}
}
