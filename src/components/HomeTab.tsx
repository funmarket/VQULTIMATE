import React, { useEffect, useState } from 'react';
import { MapPin, CheckCircle2 } from 'lucide-react';
import { fetchNearbyPlaces, VibePlace } from '../domains/d05_places';
import { getDeviceLocation } from '../domains/d04_geo_presence';
import { fetchCulturalTrails, fetchVibeGuardians, CulturalTrail, VibeGuardian, TrailWaypoint } from '../domains/d06_trails';
import { fetchActiveFlashEvent, fetchFlashEvents, submitVibeSuggestion, FlashEvent, SuggestionCategory } from '../domains/d11_events';
import { fetchCommentsForPost, addCommentToPost, VibeComment } from '../domains/d12_social';
import { fetchCityPulses, VibePulsesSummary, CityPulse } from '../domains/d04_geo_presence';
import { UserProfile } from '../domains/d01_auth';
import { pollWhileVisible } from '../lib/requests';
import { TrailDetailModal } from './TrailDetailModal';
import { GuardianDetailModal } from './GuardianDetailModal';
import { CreateFlashModal } from './CreateFlashModal';
import { SuggestVibeModal } from './SuggestVibeModal';
import { FlashEventDetailModal } from './FlashEventDetailModal';
import { HomeFlashDiscoveryPanel } from './HomeFlashDiscoveryPanel';
import { HomeSocialFeed } from './HomeSocialFeed';
import { VibePulsesCarousel } from './VibePulsesCarousel';
import { HomeEventsSection } from './HomeEventsSection';
import { HomeActivitiesSection } from './HomeActivitiesSection';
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
    totalLiveVibes: 0,
    source: 'calculated_baseline'
  });
  const [flashEvent, setFlashEvent] = useState<FlashEvent | null>(null);
  const [flashEvents, setFlashEvents] = useState<FlashEvent[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [selectedTrail, setSelectedTrail] = useState<CulturalTrail | null>(null);
  const [selectedGuardian, setSelectedGuardian] = useState<VibeGuardian | null>(null);
  const [selectedFlashEvent, setSelectedFlashEvent] = useState<FlashEvent | null>(null);
  const [isCreateFlashOpen, setIsCreateFlashOpen] = useState(false);
  const [isSuggestModalOpen, setIsSuggestModalOpen] = useState(false);
  const [rsvpJoined, setRsvpJoined] = useState(false);
  const [rsvpLoading, setRsvpLoading] = useState(false);
  const [homeToast, setHomeToast] = useState<string | null>(null);

  const currentVibe = user?.interests?.[0] || null;
  const lastCheckin: string | null = null;

  // Social feed comments modal state
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [comments, setComments] = useState<VibeComment[]>([]);
  const [newComment, setNewComment] = useState('');

  const loadFlash = async () => {
    const ev = await fetchActiveFlashEvent();
    const evs = await fetchFlashEvents();
    setFlashEvent(ev);
    if (ev) setSecondsLeft(ev.seconds_left);
    setFlashEvents(evs.length > 0 ? evs : (ev ? [ev] : []));
  };

  useEffect(() => {
    fetchVibeGuardians().then(setGuardians);
    fetchCulturalTrails().then(setTrails);
    loadFlash();
    const stopFlashPoll = pollWhileVisible(loadFlash, 60000);

    getDeviceLocation().then((locState) => {
      fetchNearbyPlaces(locState.coords).then(setPlaces);
      fetchCityPulses(locState.coords).then(setPulsesSummary);
    });

    return stopFlashPoll;
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const showToast = (msg: string) => {
    setHomeToast(msg);
    setTimeout(() => setHomeToast(null), 3000);
  };

  const handleRsvp = async () => {
    if (!flashEvent) return;
    setRsvpLoading(true);
    // Real D11 Events RSVP backend contract is not yet provisioned in Supabase (tables flash_events / flash_event_rsvps do not exist).
    setRsvpLoading(false);
    showToast('Joining these events is not available yet.');
  };

  const handleSuggestSubmit = async (value: { title: string; description: string; category: SuggestionCategory }) => {
    const res = await submitVibeSuggestion(value);
    if (res.success) {
      showToast('Vibe suggestion submitted to review queue.');
      setIsSuggestModalOpen(false);
    }
    return res;
  };

  const handleViewCityMap = (city?: CityPulse) => {
    if (city) {
      showToast(`Exploring map for ${city.city}...`);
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

      <HomeCheckIns currentVibe={currentVibe} lastCheckin={lastCheckin} />

            {/* Canonical Home Flash & Suggestions Discovery Panel */}
      <HomeFlashDiscoveryPanel
        flashEvent={flashEvent}
        flashEvents={flashEvents}
        onSelectFlashEvent={(ev) => setSelectedFlashEvent(ev)}
        secondsLeft={secondsLeft}
        places={places}
        pulsesSummary={pulsesSummary}
        onCreateFlash={() => setIsCreateFlashOpen(true)}
        onNavigateTab={onNavigateTab}
        onSelectPlace={onSelectPlace}
        onNotify={showToast}
        onSuggestVibe={() => setIsSuggestModalOpen(true)}
        onRsvp={handleRsvp}
        rsvpEnabled={false}
        suggestionEnabled={true}
        rsvpJoined={rsvpJoined}
        rsvpLoading={rsvpLoading}
      />

      {/* Suggest Vibe Modal */}
      {isSuggestModalOpen && (
        <SuggestVibeModal
          onClose={() => setIsSuggestModalOpen(false)}
          onSubmit={handleSuggestSubmit}
          onSubmitted={() => {
            setIsSuggestModalOpen(false);
            showToast('Vibe suggestion successfully submitted for review.');
          }}
        />
      )}

      {/* Flash Event Detail Modal */}
      {selectedFlashEvent && (
        <FlashEventDetailModal
          event={selectedFlashEvent}
          place={places.find(p => p.id === selectedFlashEvent.place_id)}
          onClose={() => setSelectedFlashEvent(null)}
          onViewPlace={(p) => {
            setSelectedFlashEvent(null);
            onSelectPlace(p);
          }}
          onRsvp={handleRsvp}
          rsvpEnabled={false}
          rsvpJoined={rsvpJoined}
          rsvpLoading={rsvpLoading}
        />
      )}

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
      <HomeEventsSection
        onNavigateTab={onNavigateTab}
        onToast={showToast}
      />

      {/* Home Activities Section */}
      <HomeActivitiesSection
        onNavigateTab={onNavigateTab}
        onToast={showToast}
      />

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

      {/* Create Flash Event Modal */}
      {isCreateFlashOpen && (
        <CreateFlashModal
          user={user}
          canCreate={Boolean(user?.role === 'admin' || user?.tier === 'pro' || user?.tier === 'business' || user?.accountType === 'pro')}
          places={places}
          onClose={() => setIsCreateFlashOpen(false)}
          onCreated={loadFlash}
          onToast={showToast}
        />
      )}
    </div>
  );
};
