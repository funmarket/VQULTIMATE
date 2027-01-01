import {useCallback,useEffect,useRef,useState} from 'react';
import {askForAccount,type UserProfile} from '../../domains/d01_auth';
import {fetchOfficialEvents,subscribeEventUpdates,setEventRsvp,setEventSaved,manageOfficialEvent,type D11Read,type OfficialEventCard} from '../../domains/d11_events';
import {onHiddenPeopleChanged} from '../../domains/d21_safety';
import {fetchGatheringPlace,type VibePlace} from '../../domains/d05_places';
import {useEventAuthority} from '../home/useEventAuthority';

export function useOfficialEvents(user:UserProfile|null,placeId?:string|null,onSelectPlace?:(place:VibePlace)=>void,onToast?:(message:string)=>void){
 const scope=JSON.stringify([user?.id||'guest',placeId||null]);
 const active=useRef(false),current=useRef(scope),generation=useRef(0),busy=useRef(false);current.current=scope;
 const [view,setView]=useState<{scope:string;feed:D11Read<OfficialEventCard[]>}|null>(null);
 const [command,setCommand]=useState<{scope:string;pending:string|null;error:string|null}>({scope,pending:null,error:null});
 const [modal,setModal]=useState<{scope:string;kind:'create'|'edit'|'details'|'cancel';row?:OfficialEventCard}|null>(null);
 const [focus,setFocus]=useState<{scope:string;row:OfficialEventCard}|null>(null);
 const authority=useEventAuthority(user);
 const feed:D11Read<OfficialEventCard[]>=view?.scope===scope?view.feed:{status:'loading',data:[]};
 const pending=command.scope===scope?command.pending:null,error=command.scope===scope?command.error:null;
 const selected=modal?.scope===scope?modal:null;
 const available=authority.status==='ready'&&(authority.data.pro||authority.data.businesses.length>0);
 const setError=(message:string|null)=>setCommand(old=>({scope,pending:old.scope===scope?old.pending:null,error:message}));
 const refresh=useCallback(async()=>{
  const run=++generation.current;
  const result=await fetchOfficialEvents(placeId,user?.id??null);
  if(!active.current||current.current!==scope||run!==generation.current)return;
  setView(old=>({scope,feed:result.status==='unavailable'?{...result,data:old?.scope===scope?old.feed.data:[]}:result}));
 },[scope,user?.id,placeId]);
 useEffect(()=>{
  active.current=true;busy.current=false;void refresh();
  const stop=subscribeEventUpdates(()=>void refresh());
  const hidden=onHiddenPeopleChanged(()=>{setView({scope,feed:{status:'loading',data:[]}});setModal(null);void refresh();});
  const visibility=()=>{if(document.visibilityState==='visible')void refresh();};document.addEventListener('visibilitychange',visibility);
  return()=>{active.current=false;generation.current++;stop();hidden();document.removeEventListener('visibilitychange',visibility);};
 },[scope,refresh]);
 const updateRow=(id:string,updater:(row:OfficialEventCard)=>OfficialEventCard)=>setView(old=>old?.scope===scope?{scope,feed:{...old.feed,data:(old.feed.data||[]).map(row=>row.id===id?updater(row):row)}}:old);
 const run=async(id:string,work:()=>Promise<void>)=>{
  if(!user){askForAccount();return;}if(busy.current)return;
  busy.current=true;setCommand({scope,pending:id,error:null});
  try{await work();}catch(e:any){if(active.current&&current.current===scope)setCommand({scope,pending:null,error:e?.message||'Action not confirmed.'});}
  finally{if(active.current&&current.current===scope){busy.current=false;setCommand(old=>({...old,pending:null}));}}
 };
 const openCreate=()=>{if(!user){askForAccount();return;}if(!available){setError('Verified Pro or business organizer required.');return;}setError(null);setModal({scope,kind:'create'});};
 const openDetails=(id:string)=>{const row=feed.data?.find(x=>x.id===id);if(row)setModal({scope,kind:'details',row});};
 const openVenue=onSelectPlace?(id:string)=>{void fetchGatheringPlace(id).then(place=>{if(active.current&&current.current===scope){if(place){setModal(null);onSelectPlace(place);}else setError('Venue unavailable.');}}).catch(()=>{if(active.current&&current.current===scope)setError('Venue unavailable.');});}:undefined;
 const onCreated=(row:OfficialEventCard)=>{
  if(!active.current||current.current!==scope)return;
  setView(old=>({scope,feed:{status:'ready',data:[row,...(old?.scope===scope?old.feed.data||[]:[]).filter(x=>x.id!==row.id)].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))}}));
  setFocus({scope,row});setModal(null);onToast?.('Event saved.');void refresh();
 };
 const onRsvp=(id:string,desired:boolean)=>void run(id,async()=>{
  const saved=await setEventRsvp(user!.id,id,desired);
  if(active.current&&current.current===scope)updateRow(id,row=>({...row,...saved}));await refresh();
 });
 const onSave=(id:string,desired:boolean)=>void run(id,async()=>{
  const saved=await setEventSaved(user!.id,id,desired);
  if(active.current&&current.current===scope)updateRow(id,row=>({...row,is_saved:saved}));await refresh();
 });
 const confirmCancel=()=>{if(selected?.kind!=='cancel'||!selected.row)return;const id=selected.row.id;void run(id,async()=>{
  await manageOfficialEvent(user!.id,id,null);
  if(active.current&&current.current===scope){setModal(null);onToast?.('Event cancelled.');await refresh();}
 });};
 const detail=selected?.kind==='details'&&selected.row?feed.data?.find(row=>row.id===selected.row?.id)||null:null;
 return {user,placeId,authority,available,feed,pending,error,focusRow:focus?.scope===scope?focus.row:null,selected,detail,refresh,openCreate,openDetails,openVenue,onCreated,onRsvp,onSave,confirmCancel,onEdit:(row:OfficialEventCard)=>setModal({scope,kind:'edit',row}),onCancel:(row:OfficialEventCard)=>setModal({scope,kind:'cancel',row}),close:()=>setModal(null)};
}
export type OfficialEventController=ReturnType<typeof useOfficialEvents>;
