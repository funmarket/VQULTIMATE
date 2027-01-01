import React,{useCallback,useEffect,useRef,useState} from 'react';
import { askForAccount,type UserProfile } from '../../domains/d01_auth';
import { fetchAllMeetups,subscribeToMeetupUpdates,fetchActivitySaves,setActivitySaved,setMeetupRsvp,manageActivity,type PlaceMeetup } from '../../domains/d10_activities';
import { fetchGatheringPlace,type VibePlace } from '../../domains/d05_places';
import { onHiddenPeopleChanged } from '../../domains/d21_safety';
import { HomeActivitiesSection,type ActivityFeed } from '../HomeActivitiesSection';
import { CreateActivityModal } from '../CreateActivityModal';
import { SafetyMenu } from '../safety/SafetySheet';
import { CreateVibeFlashModal } from '../CreateVibeFlashModal';

export function HomeActivitiesPanel({user,onToast,onSelectPlace}:{user:UserProfile|null;onToast:(message:string)=>void;onSelectPlace?:(place:VibePlace)=>void}){
 const [feed,setFeed]=useState<ActivityFeed>({status:'loading',data:[]});
 const [saved,setSaved]=useState<Set<string>|null>(user?null:new Set());
 const [modal,setModal]=useState<'create'|'edit'|'flash'|null>(null);
 const [edit,setEdit]=useState<PlaceMeetup|null>(null);
 const [focusRow,setFocusRow]=useState<PlaceMeetup|null>(null);
 const [pending,setPending]=useState<string|null>(null);
 const [error,setError]=useState<string|null>(null);
 const [confirmCancel,setConfirmCancel]=useState<PlaceMeetup|null>(null);
 const generation=useRef(0),mounted=useRef(false),busy=useRef(false);
 const refresh=useCallback(async()=>{
  const run=++generation.current;
  try{
   const rows=await fetchAllMeetups();
   if(mounted.current&&run===generation.current)setFeed({status:'ready',data:rows});
  }catch{
   if(mounted.current&&run===generation.current)setFeed(old=>({status:'unavailable',data:old.data}));
  }
 },[]);
 const refreshSaved=useCallback(async()=>{
  if(!user?.id){setSaved(new Set());return;}
  try{const ids=await fetchActivitySaves(user.id);if(mounted.current)setSaved(ids);}
  catch{if(mounted.current)setSaved(null);}
 },[user?.id]);
 useEffect(()=>{
  mounted.current=true;
  void refresh();void refreshSaved();
  const stop=subscribeToMeetupUpdates(()=>void refresh());
  const stopHidden=onHiddenPeopleChanged(()=>{setFeed({status:'loading',data:[]});void refresh();});
  const focus=()=>{if(document.visibilityState==='visible'){void refresh();void refreshSaved();}};
  window.addEventListener('focus',focus);window.addEventListener('online',focus);document.addEventListener('visibilitychange',focus);
  return()=>{mounted.current=false;generation.current++;stop();stopHidden();window.removeEventListener('focus',focus);window.removeEventListener('online',focus);document.removeEventListener('visibilitychange',focus);};
 },[refresh,refreshSaved]);
 const run=async(id:string,work:()=>Promise<void>)=>{
  if(!user){askForAccount();return;}
  if(busy.current)return;
  busy.current=true;setPending(id);setError(null);
  try{await work();}catch(e:any){if(mounted.current)setError(e?.message||'Action not confirmed.');}
  finally{busy.current=false;if(mounted.current)setPending(null);}
 };
 const created=(row:PlaceMeetup)=>{
  if(!mounted.current)return;
  setFeed(old=>({status:'ready',data:[row,...old.data.filter(item=>item.id!==row.id)].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at))}));
  setFocusRow(row);setModal(null);onToast('Activity saved.');void refresh();
 };
 return <>
  <HomeActivitiesSection user={user} feed={feed} savedIds={saved} pending={pending} error={error} focusRow={focusRow}
    onRetry={()=>{void refresh();void refreshSaved();}}
    onCreate={()=>{if(!user){askForAccount();return;}setEdit(null);setModal('create');}}
    onRsvp={(id,desired)=>void run(id,async()=>{
     const result=await setMeetupRsvp(id,user!.id,desired);
     if(result.success===false){await refresh();throw Error(result.error);}
     if(mounted.current)setFeed(old=>({...old,data:old.data.map(row=>row.id===id?{...row,attendee_count:result.attendeeCount,is_attending:result.isAttending}:row)}));
     await refresh();
    })}
    onSave={(id,desired)=>void run(id,async()=>{
     const result=await setActivitySaved(user!.id,id,desired);
     if(mounted.current)setSaved(old=>{const next=new Set(old||[]);if(result)next.add(id);else next.delete(id);return next;});
    })}
    renderSafety={row=><SafetyMenu className="ms-auto" subject={{type:'meetup',id:row.id}} person={{id:row.host_user_id,label:row.host_name}}/>}
    onOpenVenue={onSelectPlace? id=>{void fetchGatheringPlace(id).then(place=>{if(mounted.current){if(place)onSelectPlace(place);else setError('Venue unavailable.');}}).catch(()=>{if(mounted.current)setError('Venue unavailable.');});}:undefined}
    onEdit={row=>{setEdit(row);setModal('edit');}}
    onCancel={setConfirmCancel}/>
  {modal&&modal!=='flash'&&<CreateActivityModal key={edit?.id||'create'} user={user} existing={edit} onClose={()=>setModal(null)} onCreated={created} onOpenFlash={()=>setModal('flash')}/>}
  {modal==='flash'&&<CreateVibeFlashModal isOpen user={user} onClose={()=>setModal(null)} onCreated={()=>setModal(null)}/>}
  {confirmCancel&&<div className="fixed inset-0 z-[65] bg-black/60 flex items-center justify-center p-4">
   <div role="dialog" aria-modal="true" aria-label="Cancel activity" className="w-full max-w-sm rounded-3xl bg-white dark:bg-neutral-900 p-5 space-y-4">
    <h3 className="font-bold">Cancel {confirmCancel.title}?</h3><p className="text-sm">No new members will be able to join.</p>
    <div className="flex gap-2 justify-end"><button type="button" onClick={()=>setConfirmCancel(null)} className="rounded-xl p-3 bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Keep activity</button>
     <button type="button" disabled={!!pending} onClick={()=>void run(confirmCancel.id,async()=>{await manageActivity(user!.id,confirmCancel.id,null);if(mounted.current){setConfirmCancel(null);onToast('Activity cancelled.');await refresh();}})} className="rounded-xl p-3 bg-rose-600 text-white text-xs font-bold">Confirm cancellation</button></div>
    {error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}
   </div>
  </div>}
 </>;
}
