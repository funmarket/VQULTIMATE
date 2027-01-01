import React from 'react';
import {HomeEventsSection} from '../HomeEventsSection';
import {CreateEventModal} from '../CreateEventModal';
import {FlashEventDetailModal} from '../FlashEventDetailModal';
import {SafetyMenu} from '../safety/SafetySheet';
import {useOfficialEvents,type OfficialEventController} from './useOfficialEvents';
import type {UserProfile} from '../../domains/d01_auth';
import type {VibePlace} from '../../domains/d05_places';
import type {OfficialEventCard} from '../../domains/d11_events';
const safety=(row:OfficialEventCard)=><SafetyMenu subject={{type:'event',id:row.id}} person={row.organizer_profile_id?{id:row.organizer_profile_id,label:row.organizer_name}:undefined}/>;
export function OfficialEventsPanel({controller:c,anchorId}:{controller:OfficialEventController;anchorId?:string}){
 return <>
  <HomeEventsSection user={c.user} feed={c.feed} authority={c.authority} pending={c.pending} error={c.error} focusRow={c.focusRow} anchorId={anchorId}
    hasMore={c.hasMore} loadingMore={c.loadingMore} onLoadMore={c.loadMore} onCreate={c.openCreate} onDetails={c.openDetails} onRsvp={c.onRsvp} onSave={c.onSave} onRetry={()=>void c.refresh()} onOpenVenue={c.openVenue} onEdit={c.onEdit} onCancel={c.onCancel} renderSafety={safety}/>
  {c.selected&&(c.selected.kind==='create'||c.selected.kind==='edit')&&c.authority.status==='ready'&&<CreateEventModal key={c.selected.row?.id||'create'} user={c.user} authority={c.authority.data} presetPlace={c.placeId} existing={c.selected.row} onClose={c.close} onCreated={c.onCreated}/>}
  {c.selected?.kind==='details'&&(c.detail?<FlashEventDetailModal profileId={c.user?.id} event={c.detail} pending={c.pending===c.detail.id} error={c.error} onClose={c.close} onRsvp={state=>c.onRsvp(c.detail!.id,state)} onSave={state=>c.onSave(c.detail!.id,state)} onViewPlace={c.openVenue?()=>c.openVenue!(c.detail!.place_id):undefined} renderSafety={c.detail.can_manage?undefined:()=>safety(c.detail!)}/>:<div className="fixed inset-0 z-[70] bg-black/50 grid place-items-center p-4"><div role="dialog" aria-modal="true" aria-label={c.detailStatus==='loading'?'Loading event':'Event unavailable'} className="bg-white dark:bg-neutral-900 p-5 rounded-2xl"><p role={c.detailStatus==='loading'?'status':'alert'}>{c.detailStatus==='loading'?'Loading event…':'Event no longer available.'}</p>{c.detailStatus==='unavailable'&&<button type="button" className="mt-3 me-3 underline" onClick={c.retryDetail}>Retry</button>}<button type="button" className="mt-3 underline" onClick={c.close}>Close</button></div></div>)}
  {c.selected?.kind==='cancel'&&c.selected.row&&<div className="fixed inset-0 z-[70] bg-black/60 grid place-items-center p-4"><div role="dialog" aria-modal="true" aria-label="Cancel event" className="max-w-sm w-full rounded-3xl p-5 bg-white dark:bg-neutral-900 space-y-3"><h3 className="font-bold">Cancel {c.selected.row.title}?</h3><p className="text-sm">The event will no longer accept RSVPs.</p><div className="flex gap-3 justify-end"><button type="button" onClick={c.close} className="p-3 text-xs rounded-xl bg-[#EFEFEF] dark:bg-neutral-800">Keep event</button><button type="button" disabled={!!c.pending} onClick={c.confirmCancel} className="p-3 text-xs rounded-xl bg-rose-600 text-white font-bold">Confirm cancellation</button></div>{c.error&&<p role="alert" className="text-xs text-rose-600">{c.error}</p>}</div></div>}
 </>;
}
export function EventDirectory({user,placeId,onSelectPlace,onToast,requestedEventId}:{user:UserProfile|null;placeId?:string;onSelectPlace?:(place:VibePlace)=>void;onToast?:(message:string)=>void;requestedEventId?:string|null}){
 const c=useOfficialEvents(user,placeId,onSelectPlace,onToast);
 React.useEffect(()=>{if(requestedEventId)c.openDetails(requestedEventId);},[requestedEventId,c.openDetails]);
 return <OfficialEventsPanel controller={c}/>;
}
