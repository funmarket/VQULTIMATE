import {supabase} from '@/lib/supabase';
import {beginProfileSession,toAuthId} from '../d01_auth';
import {spreadOut} from '../../lib/requests';
import type {GatheringIntent,GatheringKind} from './gatheringState';

export interface GatheringMessage{
 id:string;content:string;created_at:string;sender_label:string;sender_profile_id:string|null;is_mine:boolean;
}
export interface GatheringPage{can_post:boolean;ends_at:string;messages:GatheringMessage[];has_more:boolean}
export const GATHERING_PAGE_SIZE=50;
export const GATHERING_HISTORY_LIMIT=200;
export type GatheringCursor=Pick<GatheringMessage,'created_at'|'id'>;
const isMessage=(x:any):x is GatheringMessage=>!!x&&typeof x.id==='string'&&typeof x.content==='string'&&typeof x.sender_label==='string'&&typeof x.created_at==='string'&&typeof x.is_mine==='boolean';
export async function resolveGatheringActor(profileId:string){
 const actor=await toAuthId(profileId);if(!actor)throw Error('Sign in again.');
 const guard=await beginProfileSession(actor);try{await guard.assertCurrent();return actor;}finally{guard.dispose();}
}
export async function readGathering(actor:string,kind:GatheringKind,id:string,window?:{floor?:GatheringCursor|null;expand?:boolean}):Promise<GatheringPage>{
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('d14_read_gathering_window',{p_actor:actor,p_kind:kind,p_id:id,p_before_time:null,p_before_id:null,p_floor_time:window?.floor?.created_at||null,p_floor_id:window?.floor?.id||null,p_expand:window?.expand===true});
  await guard.assertCurrent();
  if(error)throw Error(error.message);
  if(!data||typeof data.can_post!=='boolean'||typeof data.ends_at!=='string'||typeof data.has_more!=='boolean'||!Array.isArray(data.messages)||data.messages.length>GATHERING_HISTORY_LIMIT||!data.messages.every(isMessage))throw Error('Discussion unavailable.');
  return data;
 }finally{guard.dispose();}
}
export async function sendGathering(actor:string,kind:GatheringKind,id:string,intent:GatheringIntent):Promise<GatheringMessage>{
 const guard=await beginProfileSession(actor);
 try{
  const {data,error}=await supabase.rpc('d14_send_gathering',{p_actor:actor,p_kind:kind,p_id:id,p_message_id:intent.id,p_content:intent.content});
  await guard.assertCurrent();if(error)throw Error(error.message);
  if(!isMessage(data)||data.id!==intent.id||!data.is_mine)throw Error('Message not confirmed. Retry the same message.');
  return data;
 }finally{guard.dispose();}
}
let channelSerial=0;
/** Invalidations contain only this actor and a revision; all content is re-read through the source authorization port. */
export function watchGathering(actor:string,refresh:()=>void,invalid:()=>void,live:(ok:boolean)=>void,stale?:()=>void){
 let active=true;
 const coalesced=spreadOut(()=>{if(active)refresh();});
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{
  if(active&&(event==='SIGNED_OUT'||session?.user.id!==actor)){active=false;coalesced.cancel();invalid();}
 });
 const channel=supabase.channel('d14-gathering:'+actor+':'+(++channelSerial))
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'d14_gathering_signals',filter:'actor=eq.'+actor},()=>{stale?.();coalesced.trigger();})
  .subscribe(status=>{if(!active)return;live(status==='SUBSCRIBED');if(status==='SUBSCRIBED')coalesced.trigger();});
 const resume=()=>{if(active)coalesced.trigger();};
 window.addEventListener('focus',resume);window.addEventListener('online',resume);
 return()=>{active=false;coalesced.cancel();subscription.unsubscribe();void supabase.removeChannel(channel);window.removeEventListener('focus',resume);window.removeEventListener('online',resume);};
}
