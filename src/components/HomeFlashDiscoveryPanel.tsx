import React, { useEffect,useState } from 'react';
import { CalendarDays, Compass, Flame, MapPin, Sparkles, Users, Clock } from 'lucide-react';
import {askForAccount} from '../domains/d01_auth';
import {SuggestVibeModal,type SuggestionMode} from './SuggestVibeModal';
import type {D11Read, OfficialEventCard} from '../domains/d11_events';
import {eventPhase,admissionLabel} from './events/eventPresentation';
import { VibePlace } from '../domains/d05_places';
import { VibePulsesSummary, cityMapFocus, type CityMapFocus } from '../domains/d04_geo_presence';

interface HomeFlashDiscoveryPanelProps {
  profileId?:string|null;
  feed: D11Read<OfficialEventCard[]>;
  onBrowseEvents:()=>void;
  onOpenEvent:(id:string)=>void;
  onCreateEvent:()=>void;
  canCreateEvent:boolean;
  places: VibePlace[];
  pulsesSummary: VibePulsesSummary;
  onNavigateTab: (tab: 'explore' | 'vibe', focus?: CityMapFocus | null) => void;
  onSelectPlace: (place: VibePlace) => void;
}

const shell = 'rounded-[30px] border border-[#DBDBDB] dark:border-fuchsia-500/55 bg-white dark:bg-gradient-to-br dark:from-[#1b1920] dark:via-[#19171e] dark:to-[#17151c] p-4 sm:p-5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-[0_10px_32px_rgba(0,0,0,0.45)] space-y-5 overflow-hidden';
const whiteAction = 'min-w-0 flex-1 rounded-[22px] bg-[#0866FF] hover:bg-[#075CE5] px-3 py-3.5 text-xs sm:text-sm font-black text-white shadow-sm dark:bg-white dark:text-neutral-950 dark:shadow-xl dark:hover:bg-neutral-200 active:scale-[0.98] transition';
const outlinedAction = 'min-w-0 flex-1 rounded-[22px] border border-[#DBDBDB] bg-[#E4E6EB] px-3 py-3.5 text-xs sm:text-sm font-black text-[#050505] hover:bg-[#D8DADF] dark:border-neutral-500 dark:bg-[#26232b] dark:text-neutral-200 dark:hover:bg-neutral-700/50 active:scale-[0.98] transition';
const thumbnail = 'relative aspect-square min-w-0 overflow-hidden rounded-2xl border border-[#DBDBDB] bg-[#F0F2F5] dark:border-fuchsia-500/50 dark:bg-gradient-to-br dark:from-[#302139] dark:to-[#18151e]';

function Photo({ src, alt, className = '' }: { src?: string | null; alt: string; className?: string }) {
  if (!src || typeof src !== 'string' || !src.trim()) return null;
  return <img src={src.trim()} alt={alt} loading="lazy" className={`absolute inset-0 h-full w-full object-cover ${className}`} />;
}

export const HomeFlashDiscoveryPanel: React.FC<HomeFlashDiscoveryPanelProps> = ({
  profileId,feed, places, pulsesSummary, onNavigateTab, onSelectPlace,onBrowseEvents,onOpenEvent,onCreateEvent,canCreateEvent
}) => {
  const [suggestion,setSuggestion]=useState<{profileId:string;mode:SuggestionMode}|null>(null);
  useEffect(()=>{setSuggestion(null);},[profileId]);
  const openSuggestionForm=(mode:SuggestionMode)=>{if(!profileId){askForAccount();return;}setSuggestion({profileId,mode});};
  const suggestionModal=suggestion&&suggestion.profileId===profileId?<SuggestVibeModal profileId={suggestion.profileId} initialMode={suggestion.mode} onClose={()=>setSuggestion(null)}/>:null;
  const suggestionAction=<button type="button" aria-label="Suggest a Vibe" onClick={()=>openSuggestionForm('submit')} className={outlinedAction}>+ SUGGEST VIBE</button>;
  const historyAction=<button type="button" onClick={()=>openSuggestionForm('history')} className="w-full min-h-10 text-center text-xs font-black text-[#075CE5] dark:text-cyan-400">My suggestions</button>;
  const events=feed.data||[];
  const [now,setNow]=useState(Date.now);
  useEffect(()=>setNow(Date.now()),[feed.data]);
  useEffect(()=>{
   const next=events.flatMap(e=>[Date.parse(e.starts_at)-3600000,Date.parse(e.starts_at),Date.parse(e.ends_at)]).filter(t=>t>now).sort((a,b)=>a-b)[0];
   if(next!==undefined){const timer=setTimeout(()=>setNow(Date.now()),Math.min(2147483647,Math.max(10,next-now+20)));return()=>clearTimeout(timer);}
  },[feed.data,now]);
  const promoted=events.filter(e=>e.featured_alert&&eventPhase(e,now)!=='closed'&&Date.parse(e.starts_at)<=now+3600000);
  const alert=promoted[0];
  const picturePlaces = places.filter(place => Boolean(place.image_url && place.image_url.trim() !== ''));
  const realCities = pulsesSummary.cities.filter(city => city.type === 'city' && Boolean(city.imageUrl && city.imageUrl.trim() !== ''));
  const suggestions = [
    ...picturePlaces.map(place => ({ id: 'place:' + place.id, kind: 'place' as const, title: place.title, image: place.image_url, place })),
    ...realCities.map(city => ({ id: 'city:' + city.id, kind: 'city' as const, title: city.city, image: city.imageUrl, city }))
  ];
  const hero = suggestions[0];
  const more = suggestions.filter(item => item.id !== hero?.id).slice(0, 4);
  const openSuggestion = (item: typeof suggestions[number]) => {
    if (item.kind === 'place') onSelectPlace(item.place);
    else if (item.city.placeData) onSelectPlace(item.city.placeData);
    else onNavigateTab('explore',cityMapFocus(item.city));
  };


  const frameHeading = (title: string, detail: string) => (
    <div className="flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#0866FF]/20 bg-[#E7F3FF] text-[#075CE5] dark:border-pink-500/70 dark:bg-pink-500/10 dark:text-amber-400">
          <Sparkles className="h-5 w-5" />
        </span>
        <h2 className="text-xl sm:text-2xl font-black leading-tight tracking-tight text-[#050505] dark:text-white">{title}</h2>
      </div>
      <span className="shrink-0 rounded-full border border-[#DBDBDB] bg-[#EFEFEF] px-3 py-1.5 text-xs sm:text-xs font-black tracking-wide text-[#050505] dark:border-pink-500/50 dark:bg-pink-500/10 dark:text-pink-400">{detail}</span>
    </div>
  );

  if(alert){
   const live=eventPhase(alert,now)==='live';
   return <><section className={shell} aria-label="Official Event Alert">
    {frameHeading('Event Alert!',live?'LIVE NOW':'STARTING SOON')}
    <div className="flex gap-2.5"><button type="button" className={whiteAction} onClick={()=>onOpenEvent(alert.id)}>VIEW EVENT ↗</button>{canCreateEvent?<button type="button" className={outlinedAction} onClick={onCreateEvent}>+ CREATE EVENT</button>:<button type="button" className={outlinedAction} onClick={onBrowseEvents}>ALL EVENTS</button>}</div>
    <div className="space-y-2"><h3 className="text-xl font-black">{alert.title}</h3><p className="text-xs text-[#65676B] dark:text-neutral-300">{alert.organizer_name} · {alert.venue_name}</p><p className="text-sm">{alert.description}</p></div>
    <div className="relative h-52 overflow-hidden rounded-2xl border border-[#DBDBDB] dark:border-fuchsia-500/70 bg-[#F0F2F5] dark:bg-neutral-950">
     {alert.photo_url?<Photo src={alert.photo_url} alt={alert.title}/>:<div className="h-full flex items-center justify-center text-xs">No event photo provided</div>}
     <div className="absolute bottom-3 right-3 rounded-xl bg-black/80 text-white px-3 py-2 text-xs font-bold"><Clock className="inline h-4 w-4"/>{live?' LIVE NOW': ' Starts '+new Date(alert.starts_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</div>
    </div>
    <div className="grid grid-cols-2 gap-2 text-center text-xs"><div className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-700 p-3"><Users className="inline h-4 w-4"/> {alert.attendee_count} / {alert.max_capacity} going</div><div className="rounded-2xl border border-[#DBDBDB] dark:border-neutral-700 p-3">{admissionLabel(alert)}</div></div>
    {promoted.length>1&&<div className="grid grid-cols-3 gap-2">{promoted.slice(1,4).map(e=><button key={e.id} type="button" onClick={()=>onOpenEvent(e.id)} className={thumbnail}>{e.photo_url&&<Photo src={e.photo_url} alt={e.title}/>}<span className="absolute inset-x-0 bottom-0 bg-black/80 text-white p-1 text-xs">{e.title}</span></button>)}</div>}
    <button type="button" onClick={onBrowseEvents} className="w-full text-center text-xs font-black text-[#075CE5] dark:text-cyan-400">SEE ALL OFFICIAL EVENTS ›</button>
    <div className="flex flex-col gap-2">{suggestionAction}{historyAction}</div>
   </section>{suggestionModal}</>;
  }

  return (
    <><section className={shell} aria-label="Vibe Suggestions">
      {frameHeading('Vibe Suggestions', 'FOR YOU')}
      <div className="flex gap-2.5">
        <button type="button" onClick={() => onNavigateTab('explore')} className={whiteAction}>EXPLORE NOW! ↗</button>
        {suggestionAction}
      </div>
      <div className="space-y-1.5">
        {historyAction}
        <h3 className="text-lg font-black text-[#050505] dark:text-white">Curated for You</h3>
        <p className="text-xs sm:text-sm leading-relaxed text-[#65676B] dark:text-neutral-300">
          Explore real places, city guides and official events. Live activity measurements are separate.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <button type="button" onClick={() => onNavigateTab('explore')} className="min-w-0 rounded-2xl border border-[#DBDBDB] bg-[#F0F2F5] hover:bg-[#E4E6EB] dark:border-neutral-700 dark:bg-[#29252d] p-2 text-center transition">
          <span className="block text-sm font-black text-amber-800 dark:text-amber-400"><MapPin className="mx-auto mb-1 h-4 w-4" /> PLACES</span>
          <span className="mt-2 block border-t border-[#DBDBDB] dark:border-neutral-600 pt-2 text-xs font-bold text-[#262626] dark:text-neutral-200">EXPLORE PLACES</span>
        </button>
        <button type="button" onClick={onBrowseEvents} className="min-w-0 rounded-2xl border border-[#DBDBDB] bg-[#F0F2F5] dark:border-neutral-700 dark:bg-[#29252d] p-2 text-center">
          <span className="block text-sm font-black text-[#075CE5] dark:text-cyan-400"><CalendarDays className="mx-auto mb-1 h-4 w-4" /> EVENTS</span>
          <span className="mt-2 block border-t border-[#DBDBDB] dark:border-neutral-600 -mx-1 pt-2 text-xs font-bold tracking-tight text-[#65676B] dark:text-neutral-400">{feed.status === 'unavailable' ? 'UNAVAILABLE' : feed.status === 'loading' ? 'LOADING' : 'EXPLORE EVENTS'}</span>
        </button>
        <button type="button" onClick={() => onNavigateTab('vibe')} className="min-w-0 rounded-2xl border border-[#DBDBDB] bg-[#F0F2F5] hover:bg-[#E4E6EB] dark:border-neutral-700 dark:bg-[#29252d] p-2 text-center transition">
          <span className="block text-sm font-black text-pink-700 dark:text-pink-400"><Flame className="mx-auto mb-1 h-4 w-4" /> VIBES</span>
          <span className="mt-2 block border-t border-[#DBDBDB] dark:border-neutral-600 pt-2 text-xs font-bold text-[#262626] dark:text-neutral-200">EXPLORE VIBES</span>
        </button>
      </div>

      <div className="relative h-56 overflow-hidden rounded-2xl border border-[#DBDBDB] dark:border-fuchsia-500/80 bg-[#F0F2F5] dark:bg-gradient-to-br dark:from-fuchsia-950 dark:via-neutral-900 dark:to-blue-950 shadow-sm dark:shadow-[0_0_16px_rgba(217,70,239,0.12)]">
        {hero ? (
          <>
            <Photo src={hero.image} alt={hero.title} />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/50 pointer-events-none" />
            <button type="button" onClick={() => openSuggestion(hero)} className="absolute inset-0 flex flex-col items-start p-4 text-left text-white">
              <span className="rounded-full bg-fuchsia-900/90 px-3 py-1 text-xs font-bold">{hero.kind === 'place' ? 'SUGGESTED PLACE' : 'CITY GUIDE'}</span>
              <span className="mt-2 text-xl font-black">{hero.title}</span>
              {hero.kind === 'place' && <span className="mt-1 text-xs text-neutral-200"><MapPin className="mr-1 inline h-3.5 w-3.5 text-amber-400" /> {hero.place.address}</span>}
              <span className="mt-auto rounded-xl border border-cyan-400/60 bg-neutral-950/75 px-3 py-2 text-xs font-bold text-cyan-300">VIEW DETAILS</span>
            </button>
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-[#65676B] dark:text-neutral-300">
            <Sparkles className="h-7 w-7 text-[#075CE5] dark:text-fuchsia-400" />
            <span className="text-sm font-bold text-[#050505] dark:text-neutral-300">No suggestions available yet</span>
            <button type="button" onClick={() => onNavigateTab('explore')} className="text-xs font-bold text-[#075CE5] dark:text-cyan-300">Explore places</button>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-black text-[#050505] dark:text-white">MORE SUGGESTIONS</h3>
        <button type="button" onClick={() => onNavigateTab('explore')} className="text-xs font-black text-[#075CE5] dark:text-cyan-400">SEE ALL ›</button>
      </div>
      <div className="grid grid-cols-4 gap-2">
        {Array.from({ length: 4 }, (_, i) => {
          const item = more[i];
          return item ? (
            <button type="button" key={item.id} className={thumbnail} onClick={() => openSuggestion(item)} aria-label={`View ${item.title}`}>
              <Photo src={item.image} alt={item.title} />
            </button>
          ) : (
            <div key={'empty-' + i} className={thumbnail} role="img" aria-label="Suggestion photo unavailable">
              <div className="flex h-full items-center justify-center"><Sparkles className="h-4 w-4 text-[#CED0D4] dark:text-neutral-400" /></div>
            </div>
          );
        })}
      </div>
      <p className="text-center text-xs text-[#65676B] dark:text-neutral-300">Explore. Join. Discover new vibes around you.</p>
      <p className="text-center text-xs font-black tracking-widest text-[#075CE5] dark:text-pink-400">VIBEQUEST · SUGGESTIONS</p>
    </section>{suggestionModal}</>
  );
};
