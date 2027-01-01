import React from 'react';
import {GatheringCommunicationButton} from './messaging/GatheringCommunication';
import {GatheringReminderButton} from './notifications/GatheringReminderButton';
import {CalendarClock,MapPin,Navigation,X,ImageOff,Users,Bookmark} from 'lucide-react';
import type {OfficialEventCard} from '../domains/d11_events';
import {admissionLabel,eventDirections} from './events/eventPresentation';

interface Props{profileId?:string|null;event:OfficialEventCard;pending:boolean;error?:string|null;onClose:()=>void;onRsvp:(desired:boolean)=>void;onSave:(desired:boolean)=>void;onViewPlace?:()=>void;renderSafety?:()=>React.ReactNode}
export const FlashEventDetailModal:React.FC<Props>=({profileId,event,pending,error,onClose,onRsvp,onSave,onViewPlace,renderSafety})=>{
 const closed=!!event.cancelled_at||Date.parse(event.ends_at)<=Date.now();
 const photos=event.gallery_urls?.length?event.gallery_urls:event.photo_url?[event.photo_url]:[],direction=eventDirections(event);
 return <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 dark:bg-black/85 p-3 backdrop-blur-md">
  <div role="dialog" aria-modal="true" aria-label={event.title+' details'} className="w-full max-w-lg max-h-[92dvh] overflow-y-auto space-y-4 rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/65 bg-white dark:bg-[#1c1923] p-5 text-[#050505] dark:text-white shadow-2xl">
   <header className="flex items-start justify-between gap-3"><div><span className="text-xs font-black tracking-wider text-[#075CE5] dark:text-pink-400">OFFICIAL EVENT</span><h2 className="mt-1 text-xl font-black">{event.title}</h2></div><button type="button" aria-label="Close event details" onClick={onClose} className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 p-2"><X size={20}/></button></header>
   <div className="relative h-52 rounded-2xl overflow-hidden border border-[#E4E6EB] dark:border-fuchsia-500/50 bg-[#F0F2F5] dark:bg-neutral-950">{photos.length?<div className="h-full flex overflow-x-auto snap-x snap-mandatory">{photos.map((url,i)=><img key={url} src={url} alt={event.title+' photo '+(i+1)} className="h-full w-full shrink-0 object-cover snap-start"/>)}</div>:<div className="flex h-full items-center justify-center gap-2 text-xs"><ImageOff size={16}/>No event photo provided</div>}</div>
   <div className="flex items-center gap-2 text-sm font-semibold"><span>Organizer: {event.organizer_name}</span>{renderSafety?.()}</div>
   <p className="whitespace-pre-wrap text-sm">{event.description}</p>{closed&&<p className="text-xs font-bold" role="status">{event.cancelled_at?'Event cancelled':'Event ended'}</p>}
   <div className="space-y-2 rounded-2xl border border-[#E4E6EB] dark:border-neutral-700 p-3 text-xs">
    <div className="flex items-center gap-2"><CalendarClock size={16}/>{new Date(event.starts_at).toLocaleString()} – {new Date(event.ends_at).toLocaleString()}</div>
    <div className="flex items-center gap-2"><MapPin size={16}/>{event.venue_name}{event.venue_address?' · '+event.venue_address:''}</div>
    <div className="flex items-center gap-2"><Users size={16}/>{event.attendee_count} / {event.max_capacity} going</div>
    <p className="font-bold">{admissionLabel(event)}</p>{event.admission_details&&<p>{event.admission_details}</p>}<p>RSVP is not a ticket or payment.</p>
   </div>
   {error&&<p role="alert" className="text-xs text-rose-600">{error}</p>}
   <div className="flex flex-wrap gap-2"><GatheringCommunicationButton kind="event" id={event.id} title={event.title} profileId={profileId} eligible={event.can_manage||event.is_attending}/><GatheringReminderButton kind="event" id={event.id} profileId={profileId} revision={JSON.stringify([event.starts_at,event.ends_at,event.cancelled_at,event.hidden_at,event.is_attending,event.can_manage])}/>{!event.can_manage&&<button type="button" disabled={pending||(!event.is_attending&&(closed||event.attendee_count>=event.max_capacity))} onClick={()=>onRsvp(!event.is_attending)} className="flex-1 rounded-xl bg-[#0866FF] dark:bg-purple-500 px-3 py-3 text-xs font-black text-white disabled:opacity-50">{event.is_attending?'Cancel RSVP':closed?'RSVP closed':event.attendee_count>=event.max_capacity?'Full':'RSVP'}</button>}<button type="button" disabled={pending||!!event.cancelled_at&&!event.is_saved} onClick={()=>onSave(!event.is_saved)} aria-pressed={event.is_saved} className="rounded-xl bg-[#E4E6EB] dark:bg-neutral-800 px-3 py-3 text-xs font-bold"><Bookmark className="inline w-4 h-4 me-1"/>{event.is_saved?'Saved':'Save'}</button>{direction&&<a href={direction} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 px-3 py-3 text-xs font-bold"><Navigation className="inline w-4 h-4 me-1"/>Directions</a>}{onViewPlace&&<button type="button" onClick={onViewPlace} className="rounded-xl border border-[#DBDBDB] dark:border-neutral-700 px-3 py-3 text-xs font-bold">View place</button>}</div>
  </div>
 </div>;
};
