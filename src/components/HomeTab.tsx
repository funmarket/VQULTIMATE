import React, { useEffect, useState, useRef } from 'react';
import {
  Sparkles, MapPin, Shield, Compass, ChevronRight, ChevronLeft, Flame, Award,
  Users, Zap, Clock, Route, GitFork, CheckCircle2, Send, X, CalendarCheck
} from 'lucide-react';
import { fetchNearbyPlaces, VibePlace, getDeviceLocation } from '../domains/d03_vibe_orbit';
import { fetchCulturalTrails, fetchVibeGuardians, CulturalTrail, VibeGuardian, TrailWaypoint } from '../domains/d07_trails';
import { fetchActiveFlashEvent, fetchFlashEvents, submitVibeSuggestion, FlashEvent, SuggestionCategory } from '../domains/d11_events';
import { fetchCommentsForPost, addCommentToPost, VibeComment } from '../domains/d05_vibe';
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
  const [showAllTrails, setShowAllTrails] = useState(false);
  const [showAllGuardians, setShowAllGuardians] = useState(false);

  const currentVibe = user?.interests?.[0] || null;
  const lastCheckin: string | null = null;

  // Social feed comments modal state
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [comments, setComments] = useState<VibeComment[]>([]);
  const [newComment, setNewComment] = useState('');

  const trailsScrollRef = useRef<HTMLDivElement>(null);
  const guardiansScrollRef = useRef<HTMLDivElement>(null);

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
    showToast('RSVP is unavailable: Flash Event backend is not yet provisioned in Supabase.');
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

  const handleScrollTrails = (direction: 'left' | 'right') => {
    if (trailsScrollRef.current) {
      const scrollAmount = 300;
      trailsScrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  const handleScrollGuardians = (direction: 'left' | 'right') => {
    if (guardiansScrollRef.current) {
      const scrollAmount = 300;
      guardiansScrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  const handleWaypointCheckIn = (wp: TrailWaypoint, tr: CulturalTrail) => {
    showToast(`Checked in at "${wp.title}" on ${tr.title}. Reward verification is not yet available.`);
  };

  const handleOpenComments = async (postId: string) => {
    setActivePostId(postId);
    const comms = await fetchCommentsForPost(postId);
    setComments(comms);
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePostId || !newComment.trim() || !user) {
      showToast('Please sign in to comment.');
      return;
    }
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
          <MapPin className="w-4 h-4 text-[#0866FF] dark:text-amber-400 flex-shrink-0" />
          <span className="truncate">{user?.city || user?.district || 'Location unavailable'}</span>
        </div>
        <div className="text-xs font-bold text-[#050505] dark:text-white tracking-wide truncate">
          {user?.full_name || user?.username || 'Explorer'}
        </div>
      </div>

      {/* VIBE CHECK-INS Section (Matching Reference 2) */}
      <div className="space-y-3">
        <div className="flex items-center space-x-2">
          <div className="p-1.5 rounded-xl bg-[#E7F3FF] text-[#0866FF] border border-[#0866FF]/20 dark:bg-purple-500/20 dark:text-purple-400 dark:border-purple-500/40">
            <CalendarCheck className="w-4 h-4" />
          </div>
          <h2 className="text-sm font-black tracking-wider uppercase text-[#050505] dark:text-white">VIBE CHECK-INS</h2>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {/* Current Vibe Card */}
          <div className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1e1924] dark:via-[#16131c] dark:to-[#121017] p-3 sm:p-4 flex items-center space-x-2.5 sm:space-x-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950/80 border border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-center flex-shrink-0 shadow-inner">
              <Flame className="w-4 h-4 sm:w-5 sm:h-5 text-orange-500 animate-pulse" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs text-[#65676B] dark:text-neutral-300 font-medium truncate">Current Vibe:</div>
              <div className={`text-sm sm:text-base truncate mt-0.5 ${currentVibe ? 'font-black text-[#0866FF] dark:text-orange-400' : 'text-[#65676B] dark:text-neutral-500 italic text-[11px]'}`}>
                {currentVibe || 'No vibe set'}
              </div>
            </div>
          </div>

          {/* Last Check-in Card */}
          <div className="rounded-3xl border border-[#DBDBDB] dark:border-fuchsia-500/40 bg-white dark:bg-gradient-to-br dark:from-[#1e1924] dark:via-[#16131c] dark:to-[#121017] p-3 sm:p-4 flex items-center space-x-2.5 sm:space-x-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-2xl bg-[#F0F2F5] dark:bg-neutral-950/80 border border-[#E4E6EB] dark:border-neutral-800 flex items-center justify-center flex-shrink-0 shadow-inner">
              <MapPin className="w-4 h-4 sm:w-5 sm:h-5 text-[#0866FF] dark:text-amber-400" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs text-[#65676B] dark:text-neutral-300 font-medium truncate">Last Check-in:</div>
              <div className={`text-sm sm:text-base truncate mt-0.5 ${lastCheckin ? 'font-bold text-[#050505] dark:text-white' : 'text-[#65676B] dark:text-neutral-500 italic text-[11px]'}`}>
                {lastCheckin || 'No check-ins'}
              </div>
            </div>
          </div>
        </div>
      </div>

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

      {/* Curated Cultural Trails & Vibe Tours */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold flex items-center space-x-2 text-[#050505] dark:text-white">
              <Award className="w-5 h-5 text-amber-500 dark:text-amber-400" />
              <span>Cultural Vibes Trails & Tours</span>
            </h2>
            <p className="text-[11px] text-[#65676B] dark:text-neutral-400">Curated multi-stop circuits & pro guided expeditions</p>
          </div>
          <div className="flex items-center space-x-3">
            {trails.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllTrails(v => !v)}
                className="text-xs font-bold text-[#0866FF] dark:text-teal-400 hover:underline cursor-pointer"
              >
                {showAllTrails ? 'Show Less' : `View All (${trails.length})`}
              </button>
            )}
            <span className="text-xs text-[#65676B] dark:text-neutral-400 font-semibold">{trails.length} Total</span>
            <div className="flex items-center space-x-1 pl-2">
              <button
                onClick={() => handleScrollTrails('left')}
                className="p-1 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll trails left"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleScrollTrails('right')}
                className="p-1 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll trails right"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {trails.length > 0 ? (
          <div
            ref={trailsScrollRef}
            className="flex items-center space-x-3.5 overflow-x-auto pb-3 scrollbar-none px-1"
          >
            {(showAllTrails ? trails : trails.slice(0, 3)).map((t) => (
              <div
                key={t.id}
                onClick={() => setSelectedTrail(t)}
                className="w-72 sm:w-80 flex-shrink-0 rounded-3xl overflow-hidden bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF] dark:hover:border-amber-500/60 transition duration-300 cursor-pointer group flex flex-col shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl"
              >
                <div className="relative h-40 w-full overflow-hidden bg-neutral-200 dark:bg-neutral-950">
                  <img
                    src={t.imageUrl || t.image_url || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?auto=format&fit=crop&w=600&q=80'}
                    alt={t.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-neutral-900/80 via-neutral-900/20 to-transparent" />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <span className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full border backdrop-blur-md ${
                      t.isTour
                        ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                        : 'bg-neutral-950/80 text-emerald-300 border-emerald-500/30'
                    }`}>
                      {t.isTour ? '⬡ VIBE TOUR' : (t.category || '🧭 VIBE TRAIL')}
                    </span>
                    <span className="text-xs font-black text-amber-300 bg-neutral-950/75 px-2.5 py-1 rounded-xl border border-amber-500/40 backdrop-blur-md">
                      +{t.vq_reward} VQ
                    </span>
                  </div>

                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center space-x-2 text-[11px] text-white">
                    <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md">
                      <Clock className="w-3 h-3 text-teal-400" />
                      <span>{t.durationHours ? `${t.durationHours}h` : `${t.duration_mins}m`}</span>
                    </span>
                    <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md">
                      <Route className="w-3 h-3 text-orange-400" />
                      <span>{t.distance_km || 2.4}km</span>
                    </span>
                    <span className="flex items-center space-x-1 bg-neutral-950/70 px-2 py-0.5 rounded-lg backdrop-blur-md text-teal-300 font-semibold ml-auto">
                      <span>{t.stopsCount || t.waypoints_count || 3} Stops</span>
                    </span>
                  </div>
                </div>

                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div className="space-y-1">
                    <h3 className="font-bold text-[#050505] dark:text-white text-base group-hover:text-[#0866FF] dark:group-hover:text-amber-300 transition line-clamp-1">
                      {t.title}
                    </h3>
                    <p className="text-xs text-[#65676B] dark:text-neutral-400 line-clamp-2 leading-relaxed">
                      {t.story || t.description}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[#E4E6EB] dark:border-neutral-800/80 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <img
                        src={t.authorAvatarUrl || t.guardian_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'}
                        alt={t.authorName || t.guardian_name}
                        className="w-6 h-6 rounded-full object-cover border border-[#DBDBDB] dark:border-orange-500/40"
                      />
                      <span className="text-[11px] text-[#262626] dark:text-neutral-300 font-medium truncate max-w-[120px]">
                        {t.authorName || t.guardian_name}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#0866FF] dark:text-teal-400 font-bold flex items-center space-x-0.5 group-hover:translate-x-0.5 transition">
                      <span>Explore</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-5 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Award className="w-8 h-8 text-amber-500/70 dark:text-amber-400/60 mx-auto" />
            <h4 className="font-bold text-xs text-[#050505] dark:text-white">No cultural trails published yet</h4>
            <p className="text-[11px] text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
              Certified pathfinders and guardians are mapping the next historical trail.
            </p>
          </div>
        )}
      </div>

      {/* Active Guardians & Local Legends */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold flex items-center space-x-2 text-[#050505] dark:text-white">
              <Shield className="w-5 h-5 text-[#0866FF] dark:text-teal-400" />
              <span>Active Guardians & Local Legends</span>
            </h2>
            <p className="text-[11px] text-[#65676B] dark:text-neutral-400">Verified human guides & friendly neighborhood sentinels</p>
          </div>
          <div className="flex items-center space-x-3">
            {guardians.length > 3 && (
              <button
                type="button"
                onClick={() => setShowAllGuardians(v => !v)}
                className="text-xs font-bold text-[#0866FF] dark:text-teal-400 hover:underline cursor-pointer"
              >
                {showAllGuardians ? 'Show Less' : `View All (${guardians.length})`}
              </button>
            )}
            <span className="text-xs text-[#65676B] dark:text-neutral-400 font-semibold">{guardians.length} On Duty</span>
            <div className="flex items-center space-x-1 pl-2">
              <button
                onClick={() => handleScrollGuardians('left')}
                className="p-1 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll guardians left"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => handleScrollGuardians('right')}
                className="p-1 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
                aria-label="Scroll guardians right"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {guardians.length > 0 ? (
          <div
            ref={guardiansScrollRef}
            className="flex items-center space-x-3.5 overflow-x-auto pb-3 scrollbar-none px-1"
          >
            {(showAllGuardians ? guardians : guardians.slice(0, 3)).map((g) => {
              const isPro = g.type === 'pro';
              return (
                <div
                  key={g.id}
                  onClick={() => setSelectedGuardian(g)}
                  className="w-72 sm:w-80 flex-shrink-0 rounded-3xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 hover:border-[#0866FF] dark:hover:border-teal-500/60 p-4 flex flex-col justify-between space-y-3 transition cursor-pointer group shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl"
                >
                  <div className="flex items-center space-x-3">
                    <div className="relative flex-shrink-0">
                      <img
                        src={g.avatarUrl || g.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80'}
                        alt={g.name}
                        className="w-12 h-12 rounded-full object-cover border border-[#DBDBDB] dark:border-teal-500/40 group-hover:scale-105 transition duration-300"
                      />
                      <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 dark:bg-emerald-400 border-2 border-white dark:border-neutral-900 animate-pulse" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center space-x-1.5">
                        <span className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.2 rounded border ${
                          isPro
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30'
                            : 'bg-[#E7F3FF] text-[#0866FF] border-[#0866FF]/20 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/30'
                        }`}>
                          {g.tier || (isPro ? 'PRO GUIDE' : 'LOCAL LEGEND')}
                        </span>
                        {g.hourlyRate ? (
                          <span className="text-[10px] font-bold text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/10 px-1.5 py-0.2 rounded">
                            ${g.hourlyRate}/h
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 dark:text-teal-300 dark:bg-teal-500/10 px-1.5 py-0.2 rounded">
                            Free
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-sm text-[#050505] dark:text-white truncate group-hover:text-[#0866FF] dark:group-hover:text-amber-300 transition mt-0.5">
                        {g.name}
                      </h4>
                      <p className="text-xs text-[#65676B] dark:text-neutral-400 truncate">{g.city || g.district}</p>
                    </div>
                  </div>

                  <p className="text-xs text-[#262626] dark:text-neutral-300 line-clamp-2 leading-relaxed font-normal dark:font-light">
                    {g.bio || 'District guardian and cultural pathfinder.'}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E4E6EB] dark:border-neutral-800 text-xs">
                    <span className="text-[11px] text-emerald-600 dark:text-emerald-300 font-bold">
                      Trust {g.trustScore || g.trust_score || 95}%
                    </span>
                    <span className="text-[11px] text-[#0866FF] dark:text-teal-400 font-bold flex items-center space-x-0.5 group-hover:translate-x-0.5 transition">
                      <span>Inspect</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl bg-white dark:bg-neutral-900/60 border border-[#DBDBDB] dark:border-neutral-800/80 p-5 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none">
            <Shield className="w-8 h-8 text-[#0866FF]/60 dark:text-teal-400/60 mx-auto" />
            <h4 className="font-bold text-xs text-[#050505] dark:text-white">No guardians registered on duty</h4>
            <p className="text-[11px] text-[#65676B] dark:text-neutral-400 max-w-xs mx-auto">
              District guardian rotation active. New guardians sync when signed into Supabase.
            </p>
          </div>
        )}
      </div>

      {/* Home Events Section */}
      <HomeEventsSection
        user={user}
        onNavigateTab={onNavigateTab}
        onToast={showToast}
      />

      {/* Home Activities Section */}
      <HomeActivitiesSection
        user={user}
        onNavigateTab={onNavigateTab}
        onToast={showToast}
      />

      {/* ========================================================
          SOCIAL FEED: MY NETWORK | LOCAL VIBES | FOR YOU
          Placed right after Activities
         ======================================================== */}
      <HomeSocialFeed user={user} onOpenComments={handleOpenComments} onToast={showToast} onInspectUser={onInspectUser} />

      {/* Comments Modal for Social Feed */}
      {activePostId && (
        <div className="fixed inset-0 z-50 bg-black/60 dark:bg-black/80 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn">
          <div className="w-full sm:max-w-lg bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 rounded-t-3xl sm:rounded-3xl p-6 space-y-4 max-h-[80vh] flex flex-col shadow-2xl text-[#050505] dark:text-white">
            <div className="flex items-center justify-between border-b border-[#E4E6EB] dark:border-neutral-800 pb-3">
              <h3 className="font-bold text-base">District Comments</h3>
              <button
                onClick={() => setActivePostId(null)}
                className="text-xs text-[#65676B] hover:text-[#050505] dark:text-neutral-400 dark:hover:text-white px-2.5 py-1 rounded-xl bg-[#EFEFEF] dark:bg-neutral-800 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-3 min-h-[160px]">
              {comments.length > 0 ? (
                comments.map((comm) => (
                  <div key={comm.id} className="flex space-x-3 items-start bg-[#F0F2F5] dark:bg-neutral-950/60 p-3 rounded-2xl border border-[#E4E6EB] dark:border-neutral-800">
                    <img src={comm.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=200&q=80'} alt={comm.username} className="w-8 h-8 rounded-full object-cover" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-[#050505] dark:text-white">@{comm.username}</span>
                        <span className="text-[10px] text-[#65676B] dark:text-neutral-500">
                          {new Date(comm.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="text-xs text-[#262626] dark:text-neutral-300 mt-1">{comm.content}</p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-6 text-center text-xs text-[#65676B] dark:text-neutral-500 italic">
                  No comments yet. Start the conversation!
                </div>
              )}
            </div>

            <form onSubmit={handleSendComment} className="flex items-center space-x-2 pt-2 border-t border-[#E4E6EB] dark:border-neutral-800">
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 bg-[#F0F2F5] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-neutral-800 rounded-xl px-4 py-2.5 text-xs text-[#050505] dark:text-white placeholder-[#65676B] dark:placeholder-neutral-500 focus:outline-none focus:border-[#0866FF] dark:focus:border-teal-500"
              />
              <button
                type="submit"
                className="p-2.5 rounded-xl bg-[#0866FF] dark:bg-gradient-to-r dark:from-orange-500 dark:to-teal-500 text-white hover:opacity-90 transition cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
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
