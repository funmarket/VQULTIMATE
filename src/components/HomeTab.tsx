import React, { useEffect, useRef, useState } from 'react';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { fetchNearbyPlaces, VibePlace } from '../domains/d05_places';
import { getDeviceLocation } from '../domains/d04_geo_presence';
import { fetchCulturalTrails, fetchVibeGuardians, CulturalTrail, VibeGuardian, TrailWaypoint } from '../domains/d06_trails';
import {useOfficialEvents} from './events/useOfficialEvents';
import {OfficialEventsPanel} from './events/OfficialEventsPanel';
import { fetchCommentsForPost, addCommentToPost, VibeComment } from '../domains/d12_social';
import { fetchCityPulses, VibePulsesSummary, CityPulse, cityMapFocus, type CityMapFocus, type PulseParticipation } from '../domains/d04_geo_presence';
import type { TabType } from './BottomNav';
import { PulseParticipationControl } from './home/PulseParticipationControl';
import { UserProfile } from '../domains/d01_auth';
import { TrailDetailModal } from './TrailDetailModal';
import { GuardianDetailModal } from './GuardianDetailModal';
import { HomeFlashDiscoveryPanel } from './HomeFlashDiscoveryPanel';
import { HomeSocialFeed } from './HomeSocialFeed';
import { VibePulsesCarousel } from './VibePulsesCarousel';
import { HomeActivitiesPanel } from './home/HomeActivitiesPanel';
import { askForAccount } from '../domains/d01_auth';
import { HomeCheckIns } from './home/HomeCheckIns';
import { HomeTrailsRail } from './home/HomeTrailsRail';
import { HomeGuardiansRail } from './home/HomeGuardiansRail';
import type { GatheringNotificationDestination } from '../domains/d23_notifications';
import { HomeCommentsModal } from './home/HomeCommentsModal';

interface HomeTabProps {
  user: UserProfile | null;
  onNavigateTab: (tab: TabType, cityFocus?: CityMapFocus | null) => void;
  pulseParticipation: PulseParticipation;
  onSelectPlace: (place: VibePlace) => void;
  onInspectUser?: (profile: UserProfile) => void;
  requestedGathering?: GatheringNotificationDestination | null;
  onGatheringRequestOpened?: (destination:GatheringNotificationDestination)=>void;
}

export const HomeTab: React.FC<HomeTabProps> = ({ user, onNavigateTab, onSelectPlace, onInspectUser, pulseParticipation, requestedGathering, onGatheringRequestOpened }) => {
  const [guardians, setGuardians] = useState<VibeGuardian[]>([]);
  const [places, setPlaces] = useState<VibePlace[]>([]);
  const [trails, setTrails] = useState<CulturalTrail[]>([]);
  const [pulsesSummary, setPulsesSummary] = useState<VibePulsesSummary>({
    cities: [],
    totalCities: 0,
    totalLiveVibes: null,
    source: 'unavailable',
    status: 'loading'
  });
  const reloadPulse = useRef<(() => void) | null>(null);
  const [selectedTrail, setSelectedTrail] = useState<CulturalTrail | null>(null);
  const [selectedGuardian, setSelectedGuardian] = useState<VibeGuardian | null>(null);
  const [homeToast, setHomeToast] = useState<string | null>(null);

  const currentVibe = user?.interests?.[0] || null;

  // Social feed comments modal state
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [comments, setComments] = useState<VibeComment[]>([]);
  const [newComment, setNewComment] = useState('');

  useEffect(() => {
    let current = true;
    fetchVibeGuardians().then(value => { if (current) setGuardians(value); }).catch(console.warn);
    fetchCulturalTrails().then(value => { if (current) setTrails(value); }).catch(console.warn);

    // One nearby catalog request shared with the D04 fallback. The aggregate
    // refreshes on explicit action / foreground return, never an idle polling loop.
    let revision=0;
    let lastRead=0;
    let refresh: (()=>void) | null=null;
    getDeviceLocation().catch(()=>({coords:null})).then(locState => {
      if (!current) return;
      const nearby = fetchNearbyPlaces(locState.coords);
      nearby.then(value => { if (current) setPlaces(value); }).catch(console.warn);
      refresh = () => {
        if (!current) return;
        const run=++revision;
        lastRead=Date.now();
        void fetchCityPulses(locState.coords, nearby).then(value => {
          if (current && run===revision) setPulsesSummary(value);
        }).catch(() => {
          if (current && run===revision) setPulsesSummary({ cities:[],totalCities:0,totalLiveVibes:null,source:'unavailable',status:'unavailable' });
        });
      };
      reloadPulse.current=refresh;
      refresh();
    });
    const foregroundRefresh=()=>{
      if (document.visibilityState==='visible' && Date.now()-lastRead>=60_000) refresh?.();
    };
    window.addEventListener('focus',foregroundRefresh);
    window.addEventListener('online',foregroundRefresh);
    document.addEventListener('visibilitychange',foregroundRefresh);
    return () => {
      current=false;
      if (reloadPulse.current===refresh) reloadPulse.current=null;
      window.removeEventListener('focus',foregroundRefresh);
      window.removeEventListener('online',foregroundRefresh);
      document.removeEventListener('visibilitychange',foregroundRefresh);
    };
  }, [user?.id]);

  const showToast = (msg: string) => {
    setHomeToast(msg);
    setTimeout(() => setHomeToast(null), 3000);
  };

  const events=useOfficialEvents(user,null,onSelectPlace,showToast);
  useEffect(()=>{
    if(requestedGathering?.kind==='event'){
      events.openDetails(requestedGathering.id);
      onGatheringRequestOpened?.(requestedGathering);
    }
  },[requestedGathering,events.openDetails,onGatheringRequestOpened]);
  const browseEvents=()=>document.getElementById('home-official-events')?.scrollIntoView({behavior:'smooth',block:'start'});

  const handleViewCityMap = (city?: CityPulse) => {
    onNavigateTab('explore', cityMapFocus(city));
  };

  const handleWaypointCheckIn = (wp: TrailWaypoint, tr: CulturalTrail) => {
    showToast('Checking in at trail stops is not available yet.');
  };

  const handleOpenComments = async (postId: string) => {
    setActivePostId(postId);
    const comms = await fetchCommentsForPost(postId);
    setComments(comms);
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePostId || !newComment.trim()) return;
    if (!user) { askForAccount(); return; }
    const added = await addCommentToPost(activePostId, newComment, {
      username: user.username,
      avatar_url: user.avatar_url
    });
    if (added) {
      setComments([...comments, added]);
      setNewComment('');
    }
  };

  return (
    <div className="space-y-6 pb-24 text-[#050505] dark:text-white max-w-md mx-auto box-border overflow-x-hidden relative">
      {/* Toast Notification */}
      {homeToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0866FF] dark:bg-teal-500 text-white dark:text-neutral-950 font-bold text-xs shadow-2xl flex items-center space-x-2 animate-fadeIn border border-blue-400 dark:border-teal-300">
          <CheckCircle2 className="w-4 h-4" />
          <span>{homeToast}</span>
        </div>
      )}

      {/* Home Header: Location and Username (Clean, unboxed) */}
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center space-x-1.5 text-xs font-semibold text-[#65676B] dark:text-neutral-300">
          <MapPin className="w-4 h-4 text-[#075CE5] dark:text-amber-400 flex-shrink-0" />
          <span className="truncate">{user?.city || user?.district || 'Location unavailable'}</span>
        </div>
        <div className="text-xs font-bold text-[#050505] dark:text-white tracking-wide truncate">
          {user?.full_name || user?.username || 'Explorer'}
        </div>
      </div>

      <HomeCheckIns currentVibe={currentVibe} userId={user?.id} />

            {/* Canonical Home Flash & Suggestions Discovery Panel */}
      <HomeFlashDiscoveryPanel
        key={'home-suggestions-'+(user?.id||'guest')}
        profileId={user?.id}
        feed={events.feed}
        onBrowseEvents={browseEvents}
        onOpenEvent={events.openDetails}
        onCreateEvent={events.openCreate}
        canCreateEvent={events.available}
        places={places}
        pulsesSummary={pulsesSummary}
        onNavigateTab={onNavigateTab}
        onSelectPlace={onSelectPlace}
      />

      {/* Vibe Pulses — Exact Visual Reference & Genuine City Aggregation */}
      <VibePulsesCarousel
        summary={pulsesSummary}
        onViewMap={handleViewCityMap}
        onSelectPlace={onSelectPlace}
        onToast={showToast}
        onRefresh={() => reloadPulse.current?.()}
      />
      <PulseParticipationControl key={'pulse-participation-'+(user?.id || 'guest')} participation={pulseParticipation} cities={pulsesSummary.cities}
        onChange={async cityId => { if (await pulseParticipation.changeCity(cityId)) reloadPulse.current?.(); }} />

      <HomeTrailsRail trails={trails} onSelect={setSelectedTrail} />

      <HomeGuardiansRail guardians={guardians} onSelect={setSelectedGuardian} />

            {/* Home Events Section */}
      <OfficialEventsPanel controller={events} anchorId="home-official-events"/>

      {/* Home Activities Section */}
      <HomeActivitiesPanel key={'home-activities-'+(user?.id||'guest')} user={user} onToast={showToast} onSelectPlace={onSelectPlace}
        requestedActivityId={requestedGathering?.kind==='activity'?requestedGathering.id:null}
        onRequestedActivityOpened={()=>{if(requestedGathering?.kind==='activity')onGatheringRequestOpened?.(requestedGathering);}}/>

      {/* ========================================================
          SOCIAL FEED: MY NETWORK | LOCAL VIBES | FOR YOU
          Placed right after Activities
         ======================================================== */}
      <HomeSocialFeed user={user} onOpenComments={handleOpenComments} onToast={showToast} onInspectUser={onInspectUser} />

      {activePostId && (
        <HomeCommentsModal
          comments={comments}
          draft={newComment}
          onDraft={setNewComment}
          onSend={handleSendComment}
          onClose={() => setActivePostId(null)}
        />
      )}

            {/* Trail Detail Modal */}
      {selectedTrail && (
        <TrailDetailModal
          trail={selectedTrail}
          onClose={() => setSelectedTrail(null)}
          onStartNavigation={() => {
            setSelectedTrail(null);
            onNavigateTab('explore');
          }}
          onCheckInWaypoint={handleWaypointCheckIn}
          onToast={showToast}
        />
      )}

      {/* Guardian Detail Modal */}
      {selectedGuardian && (
        <GuardianDetailModal
          guardian={selectedGuardian}
          currentUser={user}
          trails={trails}
          onClose={() => setSelectedGuardian(null)}
          onSelectTrail={(t) => {
            setSelectedGuardian(null);
            setSelectedTrail(t);
          }}
          onLocateMap={() => {
            setSelectedGuardian(null);
            onNavigateTab('explore');
          }}
          onToast={showToast}
        />
      )}

    </div>
  );
};
