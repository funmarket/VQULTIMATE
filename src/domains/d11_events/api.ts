import {supabase} from '../../lib/supabase';
import {beginProfileSession,toAuthId} from '../d01_auth';
import {publishGatheringGallery,recoverGatheringGallery,acknowledgeGatheringGallery,cancelGatheringGallery} from '../d13_media';
import {shareRequest,forgetRequests} from '../../lib/requests';
import type {EventInput,OfficialEventCard,D11Read} from './types';
import {gatheringPage,validGatheringCursor,type GatheringPage,type GatheringCursor,type GatheringPhase} from '../../lib/gatheringPagination';

export const D11_UNAVAILABLE={status:'unavailable',reason:'Events unavailable'} as const;
const keyFor=(actor:string)=>'vq:e01:'+actor;
type Draft={id:string;payload:EventInput;signature:string};
const scope='official-event';
function draftFor(actor:string):Draft|null{try{return JSON.parse(localStorage.getItem(keyFor(actor))||'null');}catch{return null;}}
export function invalidateEventDiscovery(){forgetRequests('e01-events:');}
function emit(){invalidateEventDiscovery();if(typeof window!=='undefined')window.dispatchEvent(new Event('vq:official-events-updated'));}
async function getActor(id:string){
 const actor=await toAuthId(id);if(!actor)throw Error('Account changed.');return actor;
}
function isEvent(value:any):value is OfficialEventCard{
 return !!value&&typeof value.id==='string'&&typeof value.title==='string'&&Number.isInteger(value.attendee_count)&&Number.isInteger(value.max_capacity)&&Array.isArray(value.gallery_urls);
}
async function queryEvents(placeId?:string|null,eventId?:string|null):Promise<OfficialEventCard[]>{
 const actor=(await supabase.auth.getSession()).data.session?.user.id||'guest';
 return shareRequest('e01-events:'+actor+':'+(placeId||'')+':'+(eventId||''),900,async()=>{
  const {data,error}=await supabase.rpc('e01_list_events',{p_place_id:placeId||null,p_event_id:eventId||null});
  if(((await supabase.auth.getSession()).data.session?.user.id||'guest')!==actor)throw Error('Account changed.');
  if(error||!Array.isArray(data)||!data.every(isEvent))throw error||Error('Event feed unavailable.');
  return data;
 });
}
export async function fetchOfficialEvents(placeId?:string|null,profileId?:string|null):Promise<D11Read<OfficialEventCard[]>>{
 try{
  const actor=(await supabase.auth.getSession()).data.session?.user.id||null;
  if(profileId&&await toAuthId(profileId)!==actor)throw Error('Account changed.');
  const rows=await queryEvents(placeId);
  if(actor!==((await supabase.auth.getSession()).data.session?.user.id||null))throw Error('Account changed.');
  return {status:'ready',data:profileId===null?rows.map(row=>({...row,is_attending:false,is_saved:false,can_manage:false,can_edit:false})):rows};
 }catch(e:any){return {status:'unavailable',reason:e?.message||'Events unavailable'};}
}
function eventGuestProjection(row:OfficialEventCard,profileId?:string|null){
 return profileId===null?{...row,is_attending:false,is_saved:false,can_manage:false,can_edit:false}:row;
}
export async function fetchOfficialEventsPage(options:{placeId?:string|null;phase:GatheringPhase|'featured';cursor?:GatheringCursor|null;profileId?:string|null}):Promise<GatheringPage<OfficialEventCard>>{
 const {placeId,phase,cursor,profileId}=options;
 const actor=(await supabase.auth.getSession()).data.session?.user.id||null;
 if(profileId&&await toAuthId(profileId)!==actor)throw Error('Account changed.');
 if(cursor&&!validGatheringCursor(cursor))throw Error('Invalid event cursor.');
 return shareRequest('e01-events:page:'+JSON.stringify([actor,placeId||null,phase,cursor||null,profileId===null]),900,async()=>{
  const {data,error}=await supabase.rpc('e01_list_events_page',{p_place_id:placeId||null,p_phase:phase,p_after_start:cursor?.starts_at||null,p_after_id:cursor?.id||null});
  if(actor!==((await supabase.auth.getSession()).data.session?.user.id||null))throw Error('Account changed.');
  if(error||!Array.isArray(data)||!data.every(isEvent))throw error||Error('Event feed unavailable.');
  return gatheringPage(data.map(row=>eventGuestProjection(row,profileId)));
 });
}
export async function fetchOfficialEvent(id:string,profileId?:string|null):Promise<OfficialEventCard|null>{
 const actor=(await supabase.auth.getSession()).data.session?.user.id||null;
 if(profileId&&await toAuthId(profileId)!==actor)throw Error('Account changed.');
 const {data,error}=await supabase.rpc('e01_list_events',{p_place_id:null,p_event_id:id});
 if(actor!==((await supabase.auth.getSession()).data.session?.user.id||null))throw Error('Account changed.');
 if(error||!Array.isArray(data)||!data.every(isEvent))throw error||Error('Event unavailable.');
 const row=data[0]||null;
 if(profileId===null&&row&&(row.cancelled_at||Date.parse(row.ends_at)<=Date.now()))return null;
 return row?eventGuestProjection(row,profileId):null;
}
export async function recoverOfficialEvent(profileId:string):Promise<OfficialEventCard|null>{
 const actor=await getActor(profileId),guard=await beginProfileSession(actor);
 try {
  const media=await recoverGatheringGallery(actor,'event',scope),draft=draftFor(actor);
  const row=media?.id?await fetchOfficialEvent(media.id):draft?await fetchOfficialEvent(draft.id):null;
  await guard.assertCurrent();return row;
 } finally{guard.dispose();}
}
export async function acknowledgeOfficialEvent(profileId:string){
 const actor=await getActor(profileId);if((await supabase.auth.getSession()).data.session?.user.id!==actor)return;
 acknowledgeGatheringGallery(actor,'event',scope);localStorage.removeItem(keyFor(actor));
}
export async function cancelOfficialEventDraft(profileId:string){
 const actor=await getActor(profileId);await cancelGatheringGallery(actor,'event',scope);
 const draft=draftFor(actor);if(draft&&!await fetchOfficialEvent(draft.id))localStorage.removeItem(keyFor(actor));
}
export async function publishOfficialEvent(profileId:string,input:EventInput,photos:File[]):Promise<OfficialEventCard>{
 const actor=await getActor(profileId),guard=await beginProfileSession(actor);
 try{
  const prior=await recoverOfficialEvent(profileId);await guard.assertCurrent();if(prior)return prior;
  let row:any;
  if(photos.length)row=await publishGatheringGallery(actor,'event',scope,{...input},photos);
  else{
   const signature=JSON.stringify(input);let draft=draftFor(actor);
   if(draft&&draft.signature!==signature)draft=null;
   draft=draft||{id:crypto.randomUUID(),signature,payload:input};localStorage.setItem(keyFor(actor),JSON.stringify(draft));
   await guard.assertCurrent();
   const result=await supabase.rpc('e01_publish_event',{p_actor:actor,p_id:draft.id,p_payload:draft.payload}).then(r=>r,error=>({data:null,error}));
   await guard.assertCurrent();row=result.data;
   if(result.error||!row){forgetRequests('e01-events:');row=await fetchOfficialEvent(draft.id);await guard.assertCurrent();if(!row)throw result.error||Error('Event publication unconfirmed. Retry the same draft.');}
  }
  if(!isEvent(row))throw Error('Event publication unconfirmed.');
  await guard.assertCurrent();emit();return row;
 }finally{guard.dispose();}
}
export async function manageOfficialEvent(profileId:string,id:string,changes:EventInput|null):Promise<OfficialEventCard>{
 const actor=await getActor(profileId),guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('e01_manage_event',{p_actor:actor,p_id:id,p_cancel:changes===null,p_payload:changes});
  await guard.assertCurrent();if(error||!isEvent(data))throw error||Error('Update not confirmed.');emit();return data;
 }finally{guard.dispose();}
}
export async function setEventRsvp(profileId:string,id:string,desired:boolean):Promise<{is_attending:boolean;attendee_count:number}>{
 const actor=await getActor(profileId),guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('e01_set_event_rsvp',{p_actor:actor,p_id:id,p_attending:desired});
  await guard.assertCurrent();if(error||!data?.success||typeof data.is_attending!=='boolean'||!Number.isInteger(data.attendee_count))throw error||Error(data?.error||'RSVP not confirmed.');emit();return data;
 }finally{guard.dispose();}
}
export async function setEventSaved(profileId:string,id:string,desired:boolean):Promise<boolean>{
 const actor=await getActor(profileId),guard=await beginProfileSession(actor);
 try{const {data,error}=await supabase.rpc('e01_set_event_saved',{p_actor:actor,p_id:id,p_saved:desired});await guard.assertCurrent();if(error||typeof data!=='boolean')throw error||Error('Save not confirmed.');emit();return data;}finally{guard.dispose();}
}
// Focus/reconnect and local writes use authoritative reads. No stub polling loop.
export function subscribeEventUpdates(callback:()=>void){
 if(typeof window==='undefined')return()=>{};
 const refresh=()=>{forgetRequests('e01-events:');callback();};
 window.addEventListener('vq:official-events-updated',refresh);window.addEventListener('focus',refresh);window.addEventListener('online',refresh);
 return()=>{window.removeEventListener('vq:official-events-updated',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);};
}
