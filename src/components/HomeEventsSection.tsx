import {GatheringCommunicationButton} from './messaging/GatheringCommunication';
import React,{useEffect,useState} from 'react';
import {Calendar,MapPin,Bookmark,Navigation,ImageOff,Users} from 'lucide-react';
import type {D11Read,OfficialEventCard} from '../domains/d11_events';
import type {OrganizerAuthorityRead} from '../domains/d09_business';
import type {UserProfile} from '../domains/d01_auth';
import {eventPhase,admissionLabel,eventDirections} from './events/eventPresentation';
import type {GatheringPhase} from '../lib/gatheringPagination';

interface HomeEventsSectionProps{
 user?:UserProfile|null;feed:D11Read<OfficialEventCard[]>;authority?:OrganizerAuthorityRead;
 pending?:string|null;error?:string|null;focusRow?:OfficialEventCard|null;anchorId?:string;
 onCreate:()=>void;onRsvp:(id:string,desired:boolean)=>void;onSave:(id:string,desired:boolean)=>void;
 onDetails?:(id:string)=>void;onEdit?:(row:OfficialEventCard)=>void;onCancel?:(row:OfficialEventCard)=>void;
 onRetry?:()=>void;onOpenVenue?:(id:string)=>void;renderSafety?:(row:OfficialEventCard)=>React.ReactNode;
 hasMore?:Record<GatheringPhase,boolean>;loadingMore?:GatheringPhase|null;onLoadMore?:(phase:GatheringPhase)=>void;
 onNavigateTab?:(tab:any)=>void;onToast?:(msg:string)=>void;
}
export const HomeEventsSection:React.FC<HomeEventsSectionProps>=({user,feed,authority,pending,error,focusRow,anchorId,onCreate,onRsvp,onSave,onDetails,onEdit,onCancel,onRetry,onOpenVenue,renderSafety,hasMore,loadingMore,onLoadMore})=>{
 const events=feed.data||[];
 const [filter,setFilter]=useState<'live'|'upcoming'>('live'),[showAll,setShowAll]=useState(false),[now,setNow]=useState(Date.now);
 useEffect(()=>setNow(Date.now()),[feed.data]);
 useEffect(()=>{const next=events.flatMap(row=>[Date.parse(row.starts_at),Date.parse(row.ends_at)]).filter(t=>t>now).sort((a,b)=>a-b)[0];if(next!==undefined){const timer=setTimeout(()=>setNow(Date.now()),Math.min(2147483647,Math.max(10,next-now+20)));return()=>clearTimeout(timer);}},[feed.data,now]);
 useEffect(()=>{if(focusRow){setFilter(Date.parse(focusRow.starts_at)>Date.now()?'upcoming':'live');setShowAll(false);}},[focusRow]);
 const eligible=authority?.status==='ready'&&(authority.data.pro||authority.data.businesses.length>0);
 const canCreate=!!eligible||(!user&&authority?.status==='ready');
 const filtered=events.filter(row=>eventPhase(row,now)===filter);
 const visible=showAll?filtered:filtered.slice(0,3);
  return (
    <section id={anchorId} aria-label="Official Events" className="space-y-4 pt-2">
      {/* Header */}
      <div className="flex items-center space-x-2.5">
        <div className="p-2 rounded-2xl bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-purple-500/20 dark:text-purple-400 dark:border-purple-500/40 shadow-sm dark:shadow">
          <Calendar className="w-5 h-5 text-[#075CE5] dark:text-purple-400" />
        </div>
        <div>
          <h2 className="text-base font-black tracking-wider uppercase text-[#050505] dark:text-white">EVENTS</h2>
          <p className="text-xs text-[#65676B] dark:text-neutral-400">Live happenings & what's next</p>
        </div>
      </div>

      {/* Control Bar: Live Events | Upcoming Events | + Create Event */}
      <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1">
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => { setFilter('live'); setShowAll(false); }}
            className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
              filter === 'live'
                ? 'bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/30 shadow-sm dark:bg-teal-500/20 dark:text-teal-300 dark:border-teal-500/60 dark:shadow-md'
                : 'bg-white border border-[#DBDBDB] text-[#65676B] hover:text-[#050505] dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-[#0866FF] dark:bg-teal-400 animate-pulse" />
            <span>Live Events</span>
          </button>

          <button
            type="button"
            onClick={() => { setFilter('upcoming'); setShowAll(false); }}
            className={`px-4 py-2 rounded-full text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
              filter === 'upcoming'
                ? 'bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/30 shadow-sm dark:bg-purple-500/20 dark:text-purple-300 dark:border-purple-500/60 dark:shadow-md'
                : 'bg-white border border-[#DBDBDB] text-[#65676B] hover:text-[#050505] dark:bg-neutral-900 dark:border-neutral-800 dark:text-neutral-400 dark:hover:text-white'
            }`}
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Upcoming Events</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!canCreate} onClick={onCreate}
          className="px-4 py-2 rounded-full bg-[#0866FF] hover:bg-[#075CE5] text-white dark:bg-gradient-to-r dark:from-teal-500 dark:to-cyan-600 dark:text-neutral-950 font-black text-xs hover:opacity-95 transition disabled:cursor-not-allowed disabled:opacity-60 shadow-sm dark:shadow-lg flex-shrink-0"
        >
          + Create Event
        </button>
      </div>

      {user&&!eligible&&<p className="text-xs text-[#65676B] dark:text-neutral-400">{authority?.status==='loading'?'Checking organizer eligibility…':authority?.status==='unavailable'?'Organizer eligibility unavailable. Retry when connected.':'Official event publishing is reserved for verified Pro organizers and business or venue operators. You can create an Activity instead.'}</p>}
      {/* Photo-first official event cards. */}
      <div className="space-y-4">
        {error&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
        {feed.status==='loading'&&<p role="status">Loading events…</p>}
        {feed.status==='unavailable'&&<p role="alert" className="text-xs">Events unavailable. {events.length?'Last confirmed view shown. ':''}<button type="button" className="underline" onClick={onRetry}>Retry</button></p>}
        {visible.length > 0 ? (
          visible.map(ev => {
            const isLive=eventPhase(ev,now)==='live',photos=ev.gallery_urls?.length?ev.gallery_urls:ev.photo_url?[ev.photo_url]:[],destination=eventDirections(ev),busy=pending===ev.id;
            return (
              <div key={ev.id} className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1b1721] dark:via-[#141219] dark:to-[#0e0c12] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl space-y-4">
                
                {/* TOP: Badges & Full-width Title */}
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 flex-wrap gap-1">
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-purple-950 dark:text-purple-300 dark:border-purple-500/40">
                      EVENT
                    </span>
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#EFEFEF] text-[#65676B] border border-[#DBDBDB] dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-800">
                      {ev.category}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-[#050505] dark:text-white tracking-tight leading-snug">
                    {onDetails?<button type="button" className="text-start" onClick={()=>onDetails(ev.id)}>{ev.title}</button>:ev.title}
                  </h3>
                </div>

                {/* MIDDLE: Large Hero Photo spanning full width */}
                <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 shadow-sm dark:shadow-lg">
                  {photos.length?<div className="h-full w-full flex overflow-x-auto snap-x snap-mandatory" aria-label="Event photos">{photos.map((url,index)=><img key={url} src={url} alt={ev.title+' photo '+(index+1)} loading="lazy" className="h-full w-full shrink-0 object-cover snap-start"/>)}</div>:<div className="h-full flex items-center justify-center gap-2 text-xs text-[#65676B] dark:text-neutral-400"><ImageOff size={16}/>No event photo provided</div>}
                  {isLive && (
                    <div className="absolute bottom-3 left-3 bg-rose-950/90 text-rose-300 font-black text-xs px-3 py-1 rounded-full border border-rose-500/50 flex items-center space-x-1.5 shadow-md">
                      <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                      <span>LIVE</span>
                    </div>
                  )}
                </div>

                {/* BELOW PHOTO: Venue, Host, Location, Time Status */}
                <div className="space-y-1.5 text-xs text-[#65676B] dark:text-neutral-300">
                  <div className="font-semibold text-[#262626] dark:text-neutral-200">
                    <div className="flex items-center gap-2"><span>Organizer: {ev.organizer_name}</span>{!ev.can_manage&&renderSafety?.(ev)}</div>
                  </div>
                  <div className="flex items-center space-x-1.5 text-[#65676B] dark:text-neutral-400">
                    <MapPin className="w-4 h-4 text-pink-500 dark:text-pink-400 flex-shrink-0" />
                    {onOpenVenue?<button type="button" className="underline text-start" onClick={()=>onOpenVenue(ev.place_id)}>{ev.venue_name}</button>:<span>{ev.venue_name}</span>}{ev.venue_address&&<span> · {ev.venue_address}</span>}
                  </div>
                </div>

                <p className="text-xs">{new Date(ev.starts_at).toLocaleString()} – {new Date(ev.ends_at).toLocaleString()}</p>
                <p className="text-sm font-semibold">{admissionLabel(ev)}</p>
                {ev.description&&<p className="text-xs line-clamp-3">{ev.description}</p>}
                <div className="flex items-center gap-1.5 text-xs font-semibold"><Users size={14}/><span>{ev.attendee_count} / {ev.max_capacity} going</span></div>
                {/* BOTTOM: Action Row */}
                <div className="pt-3 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex flex-wrap items-center gap-2">
                  <GatheringCommunicationButton kind="event" id={ev.id} title={ev.title} profileId={user?.id} eligible={ev.can_manage||ev.is_attending}/>
                  {ev.can_manage?<>{ev.can_edit&&<button type="button" disabled={busy} onClick={()=>onEdit?.(ev)} className="flex-1 py-3 px-3 rounded-xl bg-[#E7F3FF] dark:bg-purple-950 dark:text-purple-300 text-xs font-bold">Edit</button>}<button type="button" disabled={busy} onClick={()=>onCancel?.(ev)} className="py-3 px-3 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Cancel event</button></>:<button type="button" disabled={busy||(!ev.is_attending&&ev.attendee_count>=ev.max_capacity)} onClick={()=>onRsvp(ev.id,!ev.is_attending)} className="flex-1 py-3 px-3 rounded-xl bg-[#0866FF] text-white dark:bg-purple-500 text-xs font-bold disabled:opacity-50">{ev.is_attending?'Cancel RSVP':ev.attendee_count>=ev.max_capacity?'Full':'RSVP'}</button>}
                  <button type="button" disabled={busy} aria-pressed={ev.is_saved} onClick={()=>onSave(ev.id,!ev.is_saved)} className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-900 text-xs font-bold flex items-center gap-1"><Bookmark className={ev.is_saved?'w-4 h-4 fill-current':'w-4 h-4'}/>{ev.is_saved?'Saved':'Save'}</button>
                  {destination?<a href={destination} target="_blank" rel="noopener noreferrer" className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-900 text-xs font-bold flex items-center gap-1"><Navigation size={14}/>Directions</a>:<span className="text-xs">Venue location unavailable</span>}
                </div>
              </div>
            );
          })
        ) : feed.status==='ready'&&!hasMore?.[filter] ? (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Calendar className="w-7 h-7 text-[#075CE5] dark:text-purple-400 mx-auto" />
            <h4 className="font-bold text-xs text-[#050505] dark:text-white">{`No ${filter} events right now`}</h4>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">Nothing is planned yet.</p>
          </div>
        ) : null}

        {hasMore?.[filter]&&onLoadMore&&<div className="text-center"><button type="button" disabled={!!loadingMore} onClick={()=>{setShowAll(true);onLoadMore(filter);}} className="px-5 py-2.5 rounded-2xl border text-xs font-bold text-[#075CE5] dark:text-teal-400 disabled:opacity-60">{loadingMore===filter?'Loading…':'Load more events'}</button></div>}
        {filtered.length > 3 && (
          <div className="text-center pt-1 pb-2">
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="px-5 py-2.5 rounded-2xl bg-white border border-[#DBDBDB] text-xs font-bold text-[#075CE5] hover:bg-[#F0F2F5] dark:bg-neutral-900 dark:border-neutral-700 dark:text-teal-400 dark:hover:bg-neutral-800 transition cursor-pointer shadow-sm dark:shadow-lg"
            >
              {showAll ? 'Show Less' : hasMore?.[filter]?'View loaded events':`View All (${filtered.length})`}
            </button>
          </div>
        )}
      </div>

    </section>
  );
};
