import React, { useEffect, useState } from 'react';
import { Footprints, MapPin, Bookmark, Navigation, Users, CalendarDays, ImageOff } from 'lucide-react';
import type { PlaceMeetup } from '../domains/d10_activities';
import type { UserProfile } from '../domains/d01_auth';
import type {GatheringPhase} from '../lib/gatheringPagination';
import { Avatar } from './Avatar';
import {GatheringCommunicationButton} from './messaging/GatheringCommunication';
import {GatheringReminderButton} from './notifications/GatheringReminderButton';

export type ActivityFeed = {status:'loading'|'ready'|'unavailable';data:PlaceMeetup[]};
interface HomeActivitiesSectionProps {
 user:UserProfile|null;
 feed:ActivityFeed;
 savedIds?:Set<string>|null;
 pending?:string|null;
 error?:string|null;
 focusRow?:PlaceMeetup|null;
 onCreate:()=>void;
 onRsvp:(id:string,attending:boolean)=>void;
 onSave?:(id:string,saved:boolean)=>void;
 onEdit?:(row:PlaceMeetup)=>void;
 onOpenVenue?:(id:string)=>void;
 renderSafety?:(row:PlaceMeetup)=>React.ReactNode;
 onCancel?:(row:PlaceMeetup)=>void;
 onRetry?:()=>void;
 hasMore?:Record<GatheringPhase,boolean>;loadingMore?:GatheringPhase|null;onLoadMore?:(phase:GatheringPhase)=>void;
 detailOnly?:boolean;onDetails?:(id:string)=>void;
 onNavigateTab?:(tab:any)=>void;
 onToast?:(msg:string)=>void;
}
const emptySaves=new Set<string>();
function activityPhase(row:PlaceMeetup,now:number){
 if(row.cancelled_at||Date.parse(row.expires_at)<=now)return 'closed';
 return Date.parse(row.starts_at)>now?'upcoming':'live';
}
export const HomeActivitiesSection:React.FC<HomeActivitiesSectionProps>=({user,feed,savedIds=emptySaves,pending,error,onCreate,onRsvp,onSave,onEdit,onCancel,onRetry,focusRow,onOpenVenue,renderSafety,hasMore,loadingMore,onLoadMore,detailOnly,onDetails})=>{
 const [filter,setFilter]=useState<'live'|'upcoming'>('live');
 const [showAll,setShowAll]=useState(false);
 const [now,setNow]=useState(()=>Date.now());
 useEffect(()=>setNow(Date.now()),[feed.data]);
 useEffect(()=>{if(focusRow){setFilter(Date.parse(focusRow.starts_at)>Date.now()?'upcoming':'live');setShowAll(false);}},[focusRow]);
 // Presentation only: refresh at the nearest saved schedule boundary, not polling the server.
 useEffect(()=>{
  const next=feed.data.flatMap(row=>[Date.parse(row.starts_at),Date.parse(row.expires_at)]).filter(t=>t>now).sort((a,b)=>a-b)[0];
  if(next!==undefined){const timer=setTimeout(()=>setNow(Date.now()),Math.min(2147483647,Math.max(10,next-now+20)));return ()=>clearTimeout(timer);}
 },[feed.data,now]);
 const filtered=detailOnly?feed.data:feed.data.filter(row=>activityPhase(row,now)===filter);
 const visible=showAll?filtered:filtered.slice(0,3);
  return (
    <section aria-label="Activities" className="space-y-4 pt-2">
      {/* Header */}
      {!detailOnly&&<>
      <div className="flex items-center space-x-2.5">
        <div className="p-2 rounded-2xl bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-teal-500/20 dark:text-teal-400 dark:border-teal-500/40 shadow-sm dark:shadow">
          <Footprints className="w-5 h-5 text-[#075CE5] dark:text-teal-400" />
        </div>
        <div>
          <h2 className="text-base font-black tracking-wider uppercase text-[#050505] dark:text-white">ACTIVITIES</h2>
          <p className="text-xs text-[#65676B] dark:text-neutral-400">Things to do, now or later</p>
        </div>
      </div>

      {/* Control Bar: Live Activities | Upcoming Activities | + Create Activity */}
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
            <span>Live Activities</span>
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
            <Footprints className="w-3.5 h-3.5" />
            <span>Upcoming Activities</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onCreate}
          className="px-4 py-2 rounded-full bg-[#0866FF] hover:bg-[#075CE5] text-white dark:bg-gradient-to-r dark:from-teal-500 dark:to-cyan-600 dark:text-neutral-950 font-black text-xs hover:opacity-95 transition cursor-pointer shadow-sm dark:shadow-lg flex-shrink-0"
        >
          + Create Activity
        </button>
      </div>

      </>}
      {/* Photo-First Vertical Cards List (ACME V9) */}
      <div className="space-y-4">
        {error && <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{error}</p>}
        {feed.status==='loading' && <p role="status">Loading activities…</p>}
        {feed.status==='unavailable' && <div role="alert" className="text-xs">Activities unavailable. {feed.data.length>0?'Last confirmed view shown. ':''}<button type="button" onClick={onRetry} className="font-bold underline">Retry</button></div>}
        {visible.length > 0 ? (
          visible.map(act => {
            const isSaved=!!savedIds?.has(act.id);
            const isHost=!!user?.id && act.host_user_id===user.id;
            const attending=!!user?.id && (act.is_attending ?? act.attendee_ids.includes(user.id));
            const count=act.attendee_count ?? act.attendee_ids.length;
            const isLive=activityPhase(act,now)==='live',closed=activityPhase(act,now)==='closed';
            const photos=act.gallery_urls?.length?act.gallery_urls:act.photo_url?[act.photo_url]:[];
            const destination=act.lat!==null&&act.lng!==null&&Number.isFinite(act.lat)&&Number.isFinite(act.lng)?'https://www.google.com/maps/dir/?'+new URLSearchParams({api:'1',destination:act.lat+','+act.lng}):null;
            const busy=pending===act.id;
            return (
              <div key={act.id} className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1b1721] dark:via-[#141219] dark:to-[#0e0c12] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl space-y-4">
                
                {/* TOP: Badges & Full-width Title */}
                <div className="space-y-2">
                  <div className="flex items-center space-x-2 flex-wrap gap-1">
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/20 dark:bg-teal-950 dark:text-teal-300 dark:border-teal-500/40">
                      ACTIVITY
                    </span>
                    <span className="text-xs font-black tracking-wider uppercase px-2.5 py-0.5 rounded-md bg-[#EFEFEF] text-[#65676B] border border-[#DBDBDB] dark:bg-neutral-900 dark:text-neutral-300 dark:border-neutral-800">
                      {act.category || 'Meetup'}
                    </span>
                  </div>
                  <h3 className="text-lg sm:text-xl font-black text-[#050505] dark:text-white tracking-tight leading-snug">
                    {onDetails&&!detailOnly?<button type="button" className="text-start" onClick={()=>onDetails(act.id)}>{act.title}</button>:act.title}
                  </h3>
                </div>

                {/* MIDDLE: Large Hero Photo spanning full width */}
                <div className="relative w-full h-48 sm:h-56 rounded-2xl overflow-hidden bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 shadow-sm dark:shadow-lg">
                  {photos.length ? <div className="h-full w-full flex overflow-x-auto snap-x snap-mandatory" aria-label="Activity photos">{photos.map((photo,index)=><img key={photo} src={photo} alt={act.title+' photo '+(index+1)} loading="lazy" className="h-full w-full shrink-0 object-cover snap-start"/>)}</div>:<div className="h-full flex items-center justify-center gap-2 text-xs text-[#65676B] dark:text-neutral-400"><ImageOff size={16}/>No photo provided</div>}
                  {isLive && (
                    <div className="absolute bottom-3 left-3 bg-teal-950/90 text-teal-300 font-black text-xs px-3 py-1 rounded-full border border-teal-500/50 flex items-center space-x-1.5 shadow-md">
                      <span className="w-2 h-2 rounded-full bg-teal-400 animate-pulse" />
                      <span>LIVE</span>
                    </div>
                  )}
                </div>

                {/* BELOW PHOTO: Location, Author, Tagline */}
                <div className="space-y-1.5 text-xs text-[#65676B] dark:text-neutral-300">
                  <div className="flex items-center space-x-1.5 text-[#262626] dark:text-neutral-200">
                    <MapPin className="w-4 h-4 text-pink-500 dark:text-pink-400 flex-shrink-0" />
                    {onOpenVenue?<button type="button" className="underline text-start" onClick={()=>onOpenVenue(act.place_id)}>{act.place_name}</button>:<span>{act.place_name}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Avatar src={act.host_avatar} alt={act.host_name} className="w-7 h-7 rounded-full"/>
                    <span>Hosted by <strong>{act.host_name}</strong></span>
                    {!isHost&&renderSafety?.(act)}
                  </div>
                  <div className="flex items-center gap-1.5"><CalendarDays size={14}/><span>{new Date(act.starts_at).toLocaleString()} – {new Date(act.expires_at).toLocaleString()}</span></div>
                  {act.description&&<p>{act.description}</p>}{closed&&<p role="status">{act.cancelled_at?'Activity cancelled':'Activity ended'}</p>}
                  <div className="font-semibold flex items-center gap-1.5"><Users size={14}/><span>{count} / {act.max_attendees} going</span></div>
                </div>

                {/* All actions use the saved Activity ID. */}
                <div className="pt-3 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex flex-wrap items-center gap-2">
                  {isHost ? <>
                    <button type="button" disabled={busy||closed} onClick={()=>onEdit?.(act)} className="flex-1 py-3 px-3 rounded-xl bg-[#E7F3FF] text-[#075CE5] dark:bg-teal-950 dark:text-teal-300 text-xs font-bold">Edit</button>
                    <button type="button" disabled={busy||closed} onClick={()=>onCancel?.(act)} className="py-3 px-3 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 text-xs font-bold">Cancel activity</button>
                  </>:<button type="button" disabled={busy||(!attending&&(closed||count>=act.max_attendees))} onClick={()=>onRsvp(act.id,!attending)} className="flex-1 py-3 px-3 rounded-xl bg-[#0866FF] text-white dark:bg-teal-500 dark:text-neutral-950 text-xs font-bold disabled:opacity-50">{attending?'Leave':closed?'Join closed':count>=act.max_attendees?'Full':'Join'}</button>}
                  <button type="button" disabled={busy||savedIds===null||!!act.cancelled_at&&!isSaved} aria-pressed={isSaved} onClick={()=>onSave?.(act.id,!isSaved)} className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-900 text-xs font-bold flex items-center gap-1 disabled:opacity-50">
                    <Bookmark className={isSaved?'w-4 h-4 fill-current':'w-4 h-4'}/>{isSaved?'Saved':'Save'}
                  </button>
                  <GatheringCommunicationButton kind="activity" id={act.id} title={act.title} profileId={user?.id} eligible={isHost||attending}/>
                  {detailOnly&&<GatheringReminderButton kind="activity" id={act.id} profileId={user?.id} revision={JSON.stringify([act.starts_at,act.expires_at,act.cancelled_at,attending,isHost,closed,isLive])}/>}
                  {destination?<a href={destination} target="_blank" rel="noopener noreferrer" className="py-3 px-3 rounded-xl bg-[#E4E6EB] dark:bg-neutral-900 text-xs font-bold flex items-center gap-1"><Navigation size={14}/>Directions</a>:<span className="text-xs">Venue location unavailable</span>}
                </div>
              </div>
            );
          })
        ) : feed.status==='ready'&&!hasMore?.[filter]&&!detailOnly ? (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800 p-6 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Footprints className="w-7 h-7 text-[#075CE5] dark:text-teal-400 mx-auto" />
            <h4 className="font-bold text-xs text-[#050505] dark:text-white">No {filter} activities right now</h4>
            <p className="text-xs text-[#65676B] dark:text-neutral-400">Explore district waypoints or create a new gathering.</p>
          </div>
        ) : null}

        {!detailOnly&&hasMore?.[filter]&&onLoadMore&&<div className="text-center"><button type="button" disabled={!!loadingMore} onClick={()=>{setShowAll(true);onLoadMore(filter);}} className="px-5 py-2.5 rounded-2xl border text-xs font-bold text-[#075CE5] dark:text-teal-400 disabled:opacity-60">{loadingMore===filter?'Loading…':'Load more activities'}</button></div>}
        {!detailOnly&&filtered.length > 3 && (
          <div className="text-center pt-1 pb-2">
            <button
              type="button"
              onClick={() => setShowAll(v => !v)}
              className="px-5 py-2.5 rounded-2xl bg-white border border-[#DBDBDB] text-xs font-bold text-[#075CE5] hover:bg-[#F0F2F5] dark:bg-neutral-900 dark:border-neutral-700 dark:text-teal-400 dark:hover:bg-neutral-800 transition cursor-pointer shadow-sm dark:shadow-lg"
            >
              {showAll ? 'Show Less' : hasMore?.[filter]?'View loaded activities':`View All (${filtered.length})`}
            </button>
          </div>
        )}
      </div>

    </section>
  );
};
