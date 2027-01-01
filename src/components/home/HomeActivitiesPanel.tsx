import React,{useCallback,useEffect,useRef,useState} from 'react';
import { askForAccount,type UserProfile } from '../../domains/d01_auth';
import { fetchMeetupPage,fetchMeetupById,invalidateActivityDiscovery,subscribeToMeetupUpdates,fetchActivitySaves,setActivitySaved,setMeetupRsvp,manageActivity,type PlaceMeetup } from '../../domains/d10_activities';
import { fetchGatheringPlace,type VibePlace } from '../../domains/d05_places';
import { onHiddenPeopleChanged } from '../../domains/d21_safety';
import { mergeGatheringRows,type GatheringCursor,type GatheringPhase } from '../../lib/gatheringPagination';
import { HomeActivitiesSection,type ActivityFeed } from '../HomeActivitiesSection';
import { CreateActivityModal } from '../CreateActivityModal';
import { SafetyMenu } from '../safety/SafetySheet';
import { CreateVibeFlashModal } from '../CreateVibeFlashModal';

type Cursors=Record<GatheringPhase,GatheringCursor|null>;
const emptyCursors:Cursors={live:null,upcoming:null};
export function HomeActivitiesPanel({user,onToast,onSelectPlace,requestedActivityId,onRequestedActivityOpened}:{user:UserProfile|null;onToast:(message:string)=>void;onSelectPlace?:(place:VibePlace)=>void;requestedActivityId?:string|null;onRequestedActivityOpened?:()=>void}){
 const scope=user?.id||'guest',current=useRef(scope);current.current=scope;
 const [view,setView]=useState<{scope:string;feed:ActivityFeed;cursors:Cursors}|null>(null);
 const feed:ActivityFeed=view?.scope===scope?view.feed:{status:'loading',data:[]};
 const cursors=view?.scope===scope?view.cursors:emptyCursors;
 const [loadingMore,setLoadingMore]=useState<GatheringPhase|null>(null);
 const [saved,setSaved]=useState<{scope:string;ids:Set<string>|null}>({scope,ids:user?null:new Set()});
 const savedIds=saved.scope===scope?saved.ids:null;
 const [modal,setModal]=useState<'create'|'edit'|'flash'|null>(null);
 const [edit,setEdit]=useState<PlaceMeetup|null>(null);
 const [focusRow,setFocusRow]=useState<PlaceMeetup|null>(null);
 const [pending,setPending]=useState<string|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [confirmCancel,setConfirmCancel]=useState<PlaceMeetup|null>(null);
 const [detail,setDetail]=useState<{scope:string;id:string;status:'loading'|'ready'|'unavailable';row:PlaceMeetup|null}|null>(null);
 const generation=useRef(0),mounted=useRef(false),busy=useRef(false),pageBusy=useRef(false),detailSequence=useRef(0);
 const detailTarget=useRef<{scope:string;id:string}|null>(null);
 const visibleDetail=detail?.scope===scope?detail:null;
 const closeDetails=useCallback(()=>{detailTarget.current=null;detailSequence.current++;setDetail(null);},[]);
 const refreshDetail=useCallback(async(id:string)=>{
  const run=++detailSequence.current;
  try{
   const row=await fetchMeetupById(id,user?.id??null);
   if(mounted.current&&current.current===scope&&run===detailSequence.current&&detailTarget.current?.id===id)setDetail({scope,id,status:row?'ready':'unavailable',row});
  }catch{
   if(mounted.current&&current.current===scope&&run===detailSequence.current&&detailTarget.current?.id===id)setDetail({scope,id,status:'unavailable',row:null});
  }
 },[scope,user?.id]);
 const openDetails=useCallback((id:string)=>{
  if(!mounted.current||current.current!==scope)return;
  detailTarget.current={scope,id};setDetail({scope,id,status:'loading',row:null});void refreshDetail(id);
 },[scope,refreshDetail]);
 const refresh=useCallback(async()=>{
  if(!mounted.current||current.current!==scope)return;
  const run=++generation.current;pageBusy.current=false;setLoadingMore(null);
  if(detailTarget.current?.scope===scope)void refreshDetail(detailTarget.current.id);
  try{
   const [live,upcoming]=await Promise.all([fetchMeetupPage({phase:'live',profileId:user?.id??null}),fetchMeetupPage({phase:'upcoming',profileId:user?.id??null})]);
   if(mounted.current&&current.current===scope&&run===generation.current)setView({scope,feed:{status:'ready',data:mergeGatheringRows(live.rows,upcoming.rows)},cursors:{live:live.next,upcoming:upcoming.next}});
  }catch{
   if(mounted.current&&current.current===scope&&run===generation.current)setView(old=>({scope,feed:{status:'unavailable',data:old?.scope===scope?old.feed.data:[]},cursors:old?.scope===scope?old.cursors:emptyCursors}));
  }
 },[scope,user?.id,refreshDetail]);
 const refreshSaved=useCallback(async()=>{
  if(!user?.id){setSaved({scope,ids:new Set()});return;}
  try{const ids=await fetchActivitySaves(user.id);if(mounted.current&&current.current===scope)setSaved({scope,ids});}
  catch{if(mounted.current&&current.current===scope)setSaved({scope,ids:null});}
 },[scope,user?.id]);
 useEffect(()=>{
  mounted.current=true;busy.current=false;closeDetails();setModal(null);setEdit(null);setFocusRow(null);setConfirmCancel(null);setPending(null);setError(null);
  void refresh();void refreshSaved();
  const stop=subscribeToMeetupUpdates(()=>void refresh());
  const stopHidden=onHiddenPeopleChanged(()=>{invalidateActivityDiscovery();closeDetails();setView({scope,feed:{status:'loading',data:[]},cursors:emptyCursors});void refresh();});
  const focus=()=>{if(document.visibilityState==='visible'){void refresh();void refreshSaved();}};
  window.addEventListener('focus',focus);window.addEventListener('online',focus);document.addEventListener('visibilitychange',focus);
  return()=>{mounted.current=false;generation.current++;detailSequence.current++;detailTarget.current=null;stop();stopHidden();window.removeEventListener('focus',focus);window.removeEventListener('online',focus);document.removeEventListener('visibilitychange',focus);};
 },[scope,refresh,refreshSaved,closeDetails]);
 useEffect(()=>{if(requestedActivityId){openDetails(requestedActivityId);onRequestedActivityOpened?.();}},[requestedActivityId,openDetails,onRequestedActivityOpened]);
 const loadMore=async(phase:GatheringPhase)=>{
  const cursor=cursors[phase];if(!cursor||pageBusy.current)return;
  const run=generation.current;pageBusy.current=true;setLoadingMore(phase);setError(null);
  try{
   const page=await fetchMeetupPage({phase,cursor,profileId:user?.id??null});
   if(mounted.current&&current.current===scope&&run===generation.current)setView(old=>old?.scope===scope?{scope,feed:{status:'ready',data:mergeGatheringRows(old.feed.data,page.rows)},cursors:{...old.cursors,[phase]:page.next}}:old);
  }catch(e:any){if(mounted.current&&current.current===scope&&run===generation.current)setError(e?.message||'More activities unavailable.');}
  finally{if(mounted.current&&current.current===scope&&run===generation.current){pageBusy.current=false;setLoadingMore(null);}}
 };
 const run=async(id:string,work:()=>Promise<void>)=>{
  if(!user){askForAccount();return;}
  if(busy.current)return;
  busy.current=true;setPending(id);setError(null);
  try{await work();}catch(e:any){if(mounted.current&&current.current===scope)setError(e?.message||'Action not confirmed.');}
  finally{if(mounted.current&&current.current===scope){busy.current=false;setPending(null);}}
 };
 const created=(row:PlaceMeetup)=>{
  if(!mounted.current||current.current!==scope)return;
  setView(old=>({scope,feed:{status:'ready',data:mergeGatheringRows(old?.scope===scope?old.feed.data:[],[row])},cursors:old?.scope===scope?old.cursors:emptyCursors}));
  setFocusRow(row);setModal(null);onToast('Activity saved.');void refresh();
 };
 const updateRow=(id:string,patch:Partial<PlaceMeetup>)=>{
  setView(old=>old?.scope===scope?{...old,feed:{...old.feed,data:old.feed.data.map(row=>row.id===id?{...row,...patch}:row)}}:old);
  setDetail(old=>old?.scope===scope&&old.id===id&&old.row?{...old,row:{...old.row,...patch}}:old);
 };
 const actions={
  user,savedIds,pending,error,
  onCreate:()=>{if(!user){askForAccount();return;}setEdit(null);setModal('create');},
  onRsvp:(id:string,desired:boolean)=>void run(id,async()=>{
   const result=await setMeetupRsvp(id,user!.id,desired);
   if(result.success===false){await refresh();throw Error(result.error);}
   if(mounted.current&&current.current===scope)updateRow(id,{attendee_count:result.attendeeCount,is_attending:result.isAttending});
   await refresh();
  }),
  onSave:(id:string,desired:boolean)=>void run(id,async()=>{
   const result=await setActivitySaved(user!.id,id,desired);
   if(mounted.current&&current.current===scope)setSaved(old=>{const next=new Set(old.scope===scope?old.ids||[]:[]);if(result)next.add(id);else next.delete(id);return {scope,ids:next};});
  }),
  renderSafety:(row:PlaceMeetup)=><SafetyMenu className="ms-auto" subject={{type:'meetup',id:row.id}} person={{id:row.host_user_id,label:row.host_name}}/>,
  onOpenVenue:onSelectPlace?(id:string)=>{void fetchGatheringPlace(id).then(place=>{if(mounted.current&&current.current===scope){if(place){closeDetails();onSelectPlace(place);}else setError('Venue unavailable.');}}).catch(()=>{if(mounted.current&&current.current===scope)setError('Venue unavailable.');});}:undefined,
  onEdit:(row:PlaceMeetup)=>{closeDetails();setEdit(row);setModal('edit');},
  onCancel:(row:PlaceMeetup)=>{closeDetails();setConfirmCancel(row);}
 };
 return <>
  <HomeActivitiesSection {...actions} feed={feed} focusRow={focusRow} hasMore={{live:!!cursors.live,upcoming:!!cursors.upcoming}} loadingMore={loadingMore} onLoadMore={loadMore}
    onRetry={()=>{void refresh();void refreshSaved();}} onDetails={openDetails}/>
  {visibleDetail&&<div className="fixed inset-0 z-[70] bg-black/60 grid place-items-center p-3"><div role="dialog" aria-modal="true" aria-label={visibleDetail.row?visibleDetail.row.title+' details':'Activity details'} className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-3xl bg-white dark:bg-neutral-900 p-4">
    <button type="button" className="mb-2 underline" onClick={closeDetails}>Close activity details</button>
    {visibleDetail.row?<HomeActivitiesSection {...actions} feed={{status:'ready',data:[visibleDetail.row]}} detailOnly/>:visibleDetail.status==='loading'?<p role="status">Loading activity…</p>:<><p role="alert">Activity unavailable.</p><button type="button" className="mt-2 underline" onClick={()=>openDetails(visibleDetail.id)}>Retry</button></>}
  </div></div>}
  {modal&&modal!=='flash'&&<CreateActivityModal key={edit?.id||'create'} user={user} existing={edit} onClose={()=>setModal(null)} onCreated={created} onOpenFlash={()=>{closeDetails();setModal('flash');}}/>}
  {modal==='flash'&&<CreateVibeFlashModal isOpen user={user} onClose={()=>setModal(null)} onCreated={()=>setModal(null)}/>}
  {confirmCancel&&<div className="fixed inset-0 z-[65] bg-black/60 flex items-center justify-center p-4">
   <div role="dialog" aria-modal="true" aria-label="Cancel activity" className="w-full max-w-sm rounded-3xl bg-white dark:bg-neutral-900 p-5 space-y-3">
    <h3 className="font-bold">Cancel {confirmCancel.title}?</h3><p className="text-sm">No new members will be able to join.</p>
    <div className="flex gap-2 justify-end"><button type="button" onClick={()=>setConfirmCancel(null)} className="rounded-xl p-3 bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Keep activity</button>
     <button type="button" disabled={!!pending} onClick={()=>void run(confirmCancel.id,async()=>{await manageActivity(user!.id,confirmCancel.id,null);if(mounted.current&&current.current===scope){setConfirmCancel(null);onToast('Activity cancelled.');await refresh();}})} className="rounded-xl p-3 bg-rose-600 text-white text-xs font-bold">Confirm cancellation</button></div>
    {error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}
   </div>
  </div>}
 </>;
}
