import React, { useEffect, useState } from 'react';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { fetchNearbyPlaces, VibePlace } from '../domains/d05_places';
import { getDeviceLocation } from '../domains/d04_geo_presence';
import { fetchCulturalTrails, fetchVibeGuardians, CulturalTrail, VibeGuardian, TrailWaypoint } from '../domains/d06_trails';
import {useOfficialEvents} from './events/useOfficialEvents';
import {OfficialEventsPanel} from './events/OfficialEventsPanel';
import { fetchCommentsForPost, addCommentToPost, VibeComment } from '../domains/d12_social';
import { fetchCityPulses, VibePulsesSummary, CityPulse } from '../domains/d04_geo_presence';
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
import { HomeCommentsModal } from './home/HomeCommentsModal';

interface HomeTabProps {
  user: UserProfile | null;
  onNavigateTab: (tab: any) => void;
  onSelectPlace: (place: VibePlace) => void;
  onInspectUser?: (profile: UserProfile) => void;
}

export const HomeTab: React.FC<HomeTabProps> = ({ user, onNavigateTab, onSelectPlace, onInspectUser }) => {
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

    getDeviceLocation().then(locState => {
      if (!current) return;
      // One nearby catalog request shared with the D04 fallback; independent city read.
      const nearby = fetchNearbyPlaces(locState.coords);
      nearby.then(value => { if (current) setPlaces(value); }).catch(console.warn);
      fetchCityPulses(locState.coords, nearby).then(value => {
        if (current) setPulsesSummary(value);
      }).catch(console.warn);
    }).catch(() => {
      if (current) setPulsesSummary({ cities: [], totalCities: 0, totalLiveVibes: null, source: 'unavailable', status: 'unavailable' });
    });

    return () => { current = false; };
  }, [user?.id]);

  const showToast = (msg: string) => {
    setHomeToast(msg);
    setTimeout(() => setHomeToast(null), 3000);
  };

  const events=useOfficialEvents(user,null,onSelectPlace,showToast);
  const browseEvents=()=>document.getElementById('home-official-events')?.scrollIntoView({behavior:'smooth',block:'start'});

  const handleViewCityMap = (city?: CityPulse) => {
    if (city) {
      showToast('Opening Explore map...');
    }
    onNavigateTab('explore');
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
      />

      <HomeTrailsRail trails={trails} onSelect={setSelectedTrail} />

      <HomeGuardiansRail guardians={guardians} onSelect={setSelectedGuardian} />

            {/* Home Events Section */}
      <OfficialEventsPanel controller={events} anchorId="home-official-events"/>

      {/* Home Activities Section */}
      <HomeActivitiesPanel key={user?.id||'guest'} user={user} onToast={showToast} onSelectPlace={onSelectPlace}/>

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
