import {useCallback,useEffect,useRef,useState} from 'react';
import {askForAccount,type UserProfile} from '../../domains/d01_auth';
import {fetchOfficialEventsPage,fetchOfficialEvent,invalidateEventDiscovery,subscribeEventUpdates,setEventRsvp,setEventSaved,manageOfficialEvent,type D11Read,type OfficialEventCard} from '../../domains/d11_events';
import {onHiddenPeopleChanged} from '../../domains/d21_safety';
import {fetchGatheringPlace,type VibePlace} from '../../domains/d05_places';
import {mergeGatheringRows,type GatheringCursor,type GatheringPhase} from '../../lib/gatheringPagination';
import {useEventAuthority} from '../home/useEventAuthority';

type Cursors=Record<GatheringPhase,GatheringCursor|null>;
type View={scope:string;feed:D11Read<OfficialEventCard[]>;cursors:Cursors};
const emptyCursors:Cursors={live:null,upcoming:null};
export function useOfficialEvents(user:UserProfile|null,placeId?:string|null,onSelectPlace?:(place:VibePlace)=>void,onToast?:(message:string)=>void){
 const scope=JSON.stringify([user?.id||'guest',placeId||null]);
 const active=useRef(false),current=useRef(scope),generation=useRef(0),busy=useRef(false);current.current=scope;
 const pageBusy=useRef(false),detailSequence=useRef(0);
 const detailTarget=useRef<{scope:string;id:string}|null>(null);
 const [view,setView]=useState<View|null>(null);
 const [loadingPage,setLoadingPage]=useState<{scope:string;phase:GatheringPhase}|null>(null);
 const [command,setCommand]=useState<{scope:string;pending:string|null;error:string|null}>({scope,pending:null,error:null});
 const [modal,setModal]=useState<{scope:string;kind:'create'|'edit'|'details'|'cancel';row?:OfficialEventCard;id?:string}|null>(null);
 const [detailView,setDetailView]=useState<{scope:string;id:string;status:'loading'|'ready'|'unavailable';row:OfficialEventCard|null}|null>(null);
 const [focus,setFocus]=useState<{scope:string;row:OfficialEventCard}|null>(null);
 const authority=useEventAuthority(user);
 const feed:D11Read<OfficialEventCard[]>=view?.scope===scope?view.feed:{status:'loading',data:[]};
 const pending=command.scope===scope?command.pending:null,error=command.scope===scope?command.error:null;
 const selected=modal?.scope===scope?modal:null;
 const available=authority.status==='ready'&&(authority.data.pro||authority.data.businesses.length>0);
 const setError=(message:string|null)=>setCommand(old=>({scope,pending:old.scope===scope?old.pending:null,error:message}));
 const clearDetail=useCallback(()=>{detailTarget.current=null;++detailSequence.current;setDetailView(null);},[]);
 const close=useCallback(()=>{clearDetail();setModal(null);},[clearDetail]);
 const refreshDetail=useCallback(async(id:string)=>{
  const run=++detailSequence.current;
  try{
   const row=await fetchOfficialEvent(id,user?.id??null);
   if(!active.current||current.current!==scope||detailSequence.current!==run||detailTarget.current?.id!==id)return;
   setDetailView({scope,id,status:row?'ready':'unavailable',row});
  }catch{
   if(active.current&&current.current===scope&&detailSequence.current===run&&detailTarget.current?.id===id)setDetailView({scope,id,status:'unavailable',row:null});
  }
 },[scope,user?.id]);
 const refresh=useCallback(async()=>{
  if(!active.current||current.current!==scope)return;
  const run=++generation.current;pageBusy.current=false;setLoadingPage(null);
  const target=detailTarget.current;
  if(target?.scope===scope)void refreshDetail(target.id);
  try{
   const [live,upcoming,featured]=await Promise.all([
    fetchOfficialEventsPage({phase:'live',placeId,profileId:user?.id??null}),
    fetchOfficialEventsPage({phase:'upcoming',placeId,profileId:user?.id??null}),
    fetchOfficialEventsPage({phase:'featured',placeId,profileId:user?.id??null})
   ]);
   if(!active.current||current.current!==scope||run!==generation.current)return;
   setView({scope,feed:{status:'ready',data:mergeGatheringRows(live.rows,upcoming.rows,featured.rows)},cursors:{live:live.next,upcoming:upcoming.next}});
  }catch(e:any){
   if(active.current&&current.current===scope&&run===generation.current)setView(old=>({scope,feed:{status:'unavailable',reason:e?.message||'Events unavailable',data:old?.scope===scope?old.feed.data:[]},cursors:old?.scope===scope?old.cursors:emptyCursors}));
  }
 },[scope,user?.id,placeId,refreshDetail]);
 useEffect(()=>{
  active.current=true;busy.current=false;clearDetail();setModal(null);void refresh();
  const stop=subscribeEventUpdates(()=>void refresh());
  const hidden=onHiddenPeopleChanged(()=>{invalidateEventDiscovery();setView({scope,feed:{status:'loading',data:[]},cursors:emptyCursors});close();void refresh();});
  const visibility=()=>{if(document.visibilityState==='visible')void refresh();};document.addEventListener('visibilitychange',visibility);
  return()=>{active.current=false;generation.current++;detailSequence.current++;detailTarget.current=null;stop();hidden();document.removeEventListener('visibilitychange',visibility);};
 },[scope,refresh,clearDetail,close]);
 const loadMore=async(phase:GatheringPhase)=>{
  const cursor=view?.scope===scope?view.cursors[phase]:null;
  if(!cursor||pageBusy.current)return;
  const run=generation.current;pageBusy.current=true;setLoadingPage({scope,phase});setError(null);
  try{
   const page=await fetchOfficialEventsPage({phase,placeId,cursor,profileId:user?.id??null});
   if(active.current&&current.current===scope&&run===generation.current)setView(old=>old?.scope===scope?{scope,feed:{status:'ready',data:mergeGatheringRows(old.feed.data||[],page.rows)},cursors:{...old.cursors,[phase]:page.next}}:old);
  }catch(e:any){if(active.current&&current.current===scope&&run===generation.current)setError(e?.message||'More events unavailable.');}
  finally{if(active.current&&current.current===scope&&run===generation.current){pageBusy.current=false;setLoadingPage(null);}}
 };
 const updateRow=(id:string,updater:(row:OfficialEventCard)=>OfficialEventCard)=>{
  setView(old=>old?.scope===scope?{...old,feed:{...old.feed,data:(old.feed.data||[]).map(row=>row.id===id?updater(row):row)}}:old);
  setDetailView(old=>old?.scope===scope&&old.id===id&&old.row?{...old,row:updater(old.row)}:old);
 };
 const run=async(id:string,work:()=>Promise<void>)=>{
  if(!user){askForAccount();return;}if(busy.current)return;
  busy.current=true;setCommand({scope,pending:id,error:null});
  try{await work();}catch(e:any){if(active.current&&current.current===scope)setCommand({scope,pending:null,error:e?.message||'Action not confirmed.'});}
  finally{if(active.current&&current.current===scope){busy.current=false;setCommand(old=>({...old,pending:null}));}}
 };
 const openCreate=()=>{if(!user){askForAccount();return;}if(!available){setError('Verified Pro or business organizer required.');return;}setError(null);clearDetail();setModal({scope,kind:'create'});};
 /** Open by canonical ID without relying on the directory's currently loaded page. */
 const openDetails=useCallback((id:string)=>{
  if(!active.current||current.current!==scope)return;
  detailTarget.current={scope,id};setDetailView({scope,id,status:'loading',row:null});setModal({scope,kind:'details',id});
  void refreshDetail(id);
 },[scope,refreshDetail]);
 const openVenue=onSelectPlace?(id:string)=>{void fetchGatheringPlace(id).then(place=>{if(active.current&&current.current===scope){if(place){close();onSelectPlace(place);}else setError('Venue unavailable.');}}).catch(()=>{if(active.current&&current.current===scope)setError('Venue unavailable.');});}:undefined;
 const onCreated=(row:OfficialEventCard)=>{
  if(!active.current||current.current!==scope)return;
  setView(old=>({scope,feed:{status:'ready',data:mergeGatheringRows(old?.scope===scope?old.feed.data||[]:[],[row])},cursors:old?.scope===scope?old.cursors:emptyCursors}));
  setFocus({scope,row});close();onToast?.('Event saved.');void refresh();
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
  if(active.current&&current.current===scope){close();onToast?.('Event cancelled.');await refresh();}
 });};
 const detail=selected?.kind==='details'&&detailView?.scope===scope&&detailView.id===selected.id?detailView.row:null;
 const detailStatus=selected?.kind==='details'&&detailView?.scope===scope&&detailView.id===selected.id?detailView.status:'loading';
 const cursors=view?.scope===scope?view.cursors:emptyCursors;
 return {user,placeId,authority,available,feed,pending,error,focusRow:focus?.scope===scope?focus.row:null,selected,detail,detailStatus,refresh,openCreate,openDetails,openVenue,onCreated,onRsvp,onSave,confirmCancel,onEdit:(row:OfficialEventCard)=>{clearDetail();setModal({scope,kind:'edit',row});},onCancel:(row:OfficialEventCard)=>{clearDetail();setModal({scope,kind:'cancel',row});},close,hasMore:{live:!!cursors.live,upcoming:!!cursors.upcoming},loadingMore:loadingPage?.scope===scope?loadingPage.phase:null,loadMore,retryDetail:()=>{if(selected?.kind==='details'&&selected.id)openDetails(selected.id);}};
}
export type OfficialEventController=ReturnType<typeof useOfficialEvents>;
