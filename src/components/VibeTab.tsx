import React, { useEffect, useState, useRef } from 'react';
import { Avatar } from './Avatar';
import { MessageCircle, Camera, ChevronLeft, ChevronRight, CheckCircle2 } from 'lucide-react';
import { pollWhileVisible } from '../lib/requests';
import { checkPlatformAdmin, askForAccount } from '../domains/d01_auth';
import { fetchVibePosts, VibePostItem, VibeComment } from '../domains/d12_social';
import { fetchDemoProfiles, UserProfile } from '../domains/d02_profiles';
import { fetchOrbitProfiles, fetchEchoProfiles } from '../domains/d03_social_graph';
import { useMatchingInbox } from '../domains/d17_matching';
import { checkDmAuthorization, fetchDirectMessages, DirectMessage } from '../domains/d14_messaging';
import {
  fetchDriftRooms,
  fetchRoomSoulCounts,
  getOrCreateDriftAlias,
  DriftRoom,
  DriftAlias,
  CANONICAL_WAVELENGTH_ROOMS
} from '../domains/d15_drift';
import { DriftIdentityModal } from './drift/DriftIdentityModal';
import { DriftRoomView } from './drift/DriftRoomView';
import { UserProfileCard } from './UserProfileCard';
import { fetchAllMeetups, subscribeToMeetupUpdates } from '../domains/d10_activities';
import { PlaceMeetup } from '../domains/d10_activities';
import { GossipPanel } from './vibe/GossipPanel';
import { DriftPanel } from './vibe/DriftPanel';
import { ConfirmedVibesPanel } from './vibe/ConfirmedVibesPanel';
import { OrbitPanel } from './vibe/OrbitPanel';
import { EchoPanel } from './vibe/EchoPanel';
import { PullsPanel } from './vibe/PullsPanel';
import { SecureChatModal } from './vibe/SecureChatModal';
import { CommentsModal } from './vibe/CommentsModal';

interface VibeTabProps {
  user: UserProfile | null;
  onNavigateShare?: () => void;
  initialComposer?: boolean;
  initialDrift?: boolean;
}

export const VibeTab: React.FC<VibeTabProps> = ({ user, onNavigateShare, initialComposer = false, initialDrift = false }) => {
  const [activeSubTab, setActiveSubTab] = useState<'gossip' | 'drift' | 'vibes' | 'orbit' | 'echo' | 'pulls'>(initialDrift ? 'drift' : 'gossip');
  const [posts, setPosts] = useState<VibePostItem[]>([]);
  const [communityProfiles, setCommunityProfiles] = useState<UserProfile[]>([]);
  const [orbitProfiles, setOrbitProfiles] = useState<UserProfile[]>([]);
  const [echoProfiles, setEchoProfiles] = useState<UserProfile[]>([]);
  const matching = useMatchingInbox(user?.id || '', activeSubTab);
  const { pending: pendingPulls, vibes: confirmedVibes } = matching.snapshot;
  const gatheringScope = user?.id ?? '';
  const [gatheringView, setSpotMeetups] = useState<{scope:string;rows:PlaceMeetup[]}|null>(null);
  const spotMeetups = gatheringView?.scope===gatheringScope ? gatheringView.rows : [];
  
  const [activePostId, setActivePostId] = useState<string | null>(null);
  const [comments, setComments] = useState<VibeComment[]>([]);
  const [dualCameraOpen, setDualCameraOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<UserProfile | null>(null);
  
  // 1:1 D14 Chat State
  const [activeChatUser, setActiveChatUser] = useState<{ id: string; name: string; handle: string; avatar: string } | null>(null);
  const [chatMessages, setChatMessages] = useState<DirectMessage[]>([]);
  const [dmAuthError, setDmAuthError] = useState<string | null>(null);
  const [notificationToast, setNotificationToast] = useState<string | null>(null);

  // Drift Subsystem State
  const [driftRooms, setDriftRooms] = useState<DriftRoom[]>(CANONICAL_WAVELENGTH_ROOMS);
  const [activeDriftRoom, setActiveDriftRoom] = useState<DriftRoom | null>(null);
  const [pendingIdentityRoom, setPendingIdentityRoom] = useState<DriftRoom | null>(null);
  const [currentDriftAlias, setCurrentDriftAlias] = useState<DriftAlias | null>(null);
  const [roomSoulCounts, setRoomSoulCounts] = useState<Record<string, number>>({});

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchVibePosts().then(setPosts);
    fetchDemoProfiles().then(setCommunityProfiles);
    fetchDriftRooms().then(setDriftRooms);
  }, []);

  // Room counts are only shown on the Drift tab.
  useEffect(() => {
    if (activeSubTab !== 'drift') return;
    const load = () => { void fetchRoomSoulCounts().then(setRoomSoulCounts); };
    load();
    return pollWhileVisible(load, 45000);
  }, [activeSubTab]);

  const effectiveUserId = user?.id || '';
  const accountRef=useRef(effectiveUserId);
  accountRef.current=effectiveUserId;
  const driftOwner=useRef(effectiveUserId);
  useEffect(() => {
    driftOwner.current=effectiveUserId;
    setActiveDriftRoom(null); setCurrentDriftAlias(null); setPendingIdentityRoom(null);
  }, [effectiveUserId]);

  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    void checkPlatformAdmin().then(admin => { if (active) setIsPlatformAdmin(admin); });
    return () => { active = false; };
  }, [user?.id]);

  const handleConfirmAliasAndEnter = async (handle: string, color: string) => {
    if (!pendingIdentityRoom) return;
    const room = pendingIdentityRoom;
    const alias = await getOrCreateDriftAlias(room.id, effectiveUserId, handle, color);
    if (accountRef.current!==effectiveUserId) return;
    if (!alias) {
      showToast('Could not join this Drift room. Please try again.');
      return;
    }
    setCurrentDriftAlias(alias);
    setPendingIdentityRoom(null);
    setActiveDriftRoom(room);
  };

  useEffect(() => {
    let gatheringActive=true, gatheringRun=0;
    setSpotMeetups(null);
    const refreshGatherings=()=>{const run=++gatheringRun;void fetchAllMeetups().then(rows=>{
      if(gatheringActive&&run===gatheringRun)setSpotMeetups({scope:gatheringScope,rows});
    }).catch(()=>{});};
    refreshGatherings();
    const unsub=subscribeToMeetupUpdates(refreshGatherings);

    if (user?.id) {
      fetchOrbitProfiles(user.id).then(setOrbitProfiles);
      fetchEchoProfiles(user.id).then(setEchoProfiles);
    } else {
      setOrbitProfiles([]);
      setEchoProfiles([]);
    }

    return () => {gatheringActive=false;unsub();};
  }, [user]);

  const showToast = (msg: string) => {
    setNotificationToast(msg);
    setTimeout(() => setNotificationToast(null), 2500);
  };

  const handleOpenChat = async (targetUser: { id: string; name: string; handle: string; avatar: string }) => {
    setDmAuthError(null);
    if (!user) {
      askForAccount();
      return;
    }
    const authCheck = await checkDmAuthorization(user.id, targetUser.id);
    const msgs = await fetchDirectMessages(user.id, targetUser.id);
    setSelectedProfile(null);
    setActiveChatUser(targetUser);
    setChatMessages(msgs);
    if (!authCheck.authorized) {
      setDmAuthError(authCheck.reason || 'Message request sent');
    }
  };

  const handleScroll = (direction: 'left' | 'right') => {
    if (scrollContainerRef.current) {
      const scrollAmount = 220;
      scrollContainerRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  };

  const subTabs = [
    {
      id: 'gossip',
      label: 'GOSSIP',
      darkActive: 'dark:bg-[#2dd4bf]/[0.08] dark:text-[#2dd4bf] dark:border-[#2dd4bf] dark:shadow-lg dark:shadow-[#2dd4bf]/20',
      darkBadge: 'dark:bg-[#2dd4bf]/20 dark:text-[#2dd4bf] dark:border-[#2dd4bf]/40',
    },
    {
      id: 'drift',
      label: 'DRIFT',
      darkActive: 'dark:bg-[#fb923c]/[0.08] dark:text-[#fb923c] dark:border-[#fb923c] dark:shadow-lg dark:shadow-[#fb923c]/20',
      darkBadge: 'dark:bg-[#fb923c]/20 dark:text-[#fb923c] dark:border-[#fb923c]/40',
    },
    {
      id: 'vibes',
      label: 'VIBES',
      badge: confirmedVibes.length ? confirmedVibes.length.toString() : undefined,
      darkActive: 'dark:bg-[#22d3ee]/[0.08] dark:text-[#22d3ee] dark:border-[#22d3ee] dark:shadow-lg dark:shadow-[#22d3ee]/20',
      darkBadge: 'dark:bg-[#22d3ee]/20 dark:text-[#22d3ee] dark:border-[#22d3ee]/40',
    },
    {
      id: 'orbit',
      label: 'ORBIT',
      badge: orbitProfiles.length ? orbitProfiles.length.toString() : undefined,
      darkActive: 'dark:bg-[#60a5fa]/[0.08] dark:text-[#60a5fa] dark:border-[#60a5fa] dark:shadow-lg dark:shadow-[#60a5fa]/20',
      darkBadge: 'dark:bg-[#60a5fa]/20 dark:text-[#60a5fa] dark:border-[#60a5fa]/40',
    },
    {
      id: 'echo',
      label: 'ECHO',
      badge: echoProfiles.length ? echoProfiles.length.toString() : undefined,
      darkActive: 'dark:bg-[#a7f3d0]/[0.08] dark:text-[#a7f3d0] dark:border-[#a7f3d0] dark:shadow-lg dark:shadow-[#a7f3d0]/20',
      darkBadge: 'dark:bg-[#a7f3d0]/20 dark:text-[#a7f3d0] dark:border-[#a7f3d0]/40',
    },
    {
      id: 'pulls',
      label: 'PULLS',
      badge: pendingPulls.length ? pendingPulls.length.toString() : undefined,
      darkActive: 'dark:bg-[#fca5a5]/[0.08] dark:text-[#fca5a5] dark:border-[#fca5a5] dark:shadow-lg dark:shadow-[#fca5a5]/20',
      darkBadge: 'dark:bg-[#fca5a5]/20 dark:text-[#fca5a5] dark:border-[#fca5a5]/40',
    },
  ];

  return (
    <div className="space-y-4 pb-32 text-[#050505] dark:text-white max-w-md mx-auto box-border overflow-x-hidden">
      {/* Toast Notification */}
      {notificationToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-2xl bg-[#0866FF] dark:bg-teal-500 text-white dark:text-neutral-950 font-bold text-xs shadow-2xl flex items-center space-x-2 animate-fadeIn border border-blue-400 dark:border-teal-300">
          <CheckCircle2 className="w-4 h-4" />
          <span>{notificationToast}</span>
        </div>
      )}

      {/* Top Header Navigation Pill (Vibe Share) */}
      <div className="rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-3 flex items-center justify-between shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-xl">
        <button
          onClick={() => setDualCameraOpen(true)}
          className="p-2.5 rounded-full bg-[#EFEFEF] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-amber-500/40 text-[#050505] dark:text-amber-300 hover:bg-[#E4E6EB] dark:hover:bg-neutral-900 transition flex items-center justify-center shadow-sm dark:shadow cursor-pointer"
          title="Open Dual-Camera Share"
        >
          <Camera className="w-5 h-5 text-[#075CE5] dark:text-amber-400" />
        </button>
        <span className="font-black text-base tracking-tight text-[#050505] dark:bg-clip-text dark:text-transparent dark:bg-gradient-to-r dark:from-orange-300 dark:via-white dark:to-teal-300">
          Vibe Share
        </span>
        <button
          onClick={() => setActiveSubTab('gossip')}
          className="p-2.5 rounded-full bg-[#EFEFEF] dark:bg-neutral-950 border border-[#DBDBDB] dark:border-amber-500/40 text-[#050505] dark:text-amber-300 hover:bg-[#E4E6EB] dark:hover:bg-neutral-900 transition flex items-center justify-center shadow-sm dark:shadow cursor-pointer"
          title="Gossip Chat Feed"
        >
          <MessageCircle className="w-5 h-5 text-[#075CE5] dark:text-teal-400" />
        </button>
      </div>

      {/* Rumi Quote Banner */}
      <div className="rounded-2xl bg-white dark:bg-neutral-900/80 border border-[#DBDBDB] dark:border-neutral-800 p-5 text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg backdrop-blur-md">
        <p className="text-sm italic font-serif text-[#262626] dark:text-amber-200/90 leading-relaxed">
          &ldquo;Out beyond ideas of wrongdoing and rightdoing, there is a field. I&apos;ll meet you there.&rdquo;
        </p>
        <p className="text-xs uppercase tracking-widest text-[#65676B] dark:text-neutral-400 font-bold">— RUMI</p>
      </div>

      {/* Horizontal User Cards Strip */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs uppercase tracking-widest font-bold text-[#65676B] dark:text-neutral-400">
            Community profiles ({communityProfiles.length})
          </span>
          <div className="flex items-center space-x-1">
            <button
              onClick={() => handleScroll('left')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll Left"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => handleScroll('right')}
              className="p-3 rounded-lg bg-white border border-[#DBDBDB] text-[#050505] hover:bg-[#EFEFEF] dark:bg-neutral-900 dark:border-neutral-800 dark:text-teal-400 dark:hover:bg-neutral-800 cursor-pointer"
              aria-label="Scroll Right"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          role="group" aria-label="Community profiles" tabIndex={0}
          className="flex items-center space-x-3 overflow-x-auto pb-2 scrollbar-none px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400"
        >
          {communityProfiles.map((p) => (
            <div
              key={p.id}
              className="relative flex-shrink-0 w-36 rounded-2xl bg-white dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 p-3 flex flex-col items-center text-center space-y-2 shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-lg hover:border-[#0866FF] dark:hover:border-teal-500/50 transition cursor-pointer"
            >
              <div className="relative">
                <Avatar
                  src={p.avatar_url}
                  alt={p.username || 'user'}
                  className="w-12 h-12 rounded-full object-cover border-2 border-[#0866FF] dark:border-orange-500 shadow"
                />
              </div>
              <div className="min-w-0 w-full">
                <h5 className="font-bold text-xs text-[#050505] dark:text-white truncate">{p.full_name || 'Explorer'}</h5>
                <p className="text-xs text-[#65676B] dark:text-teal-400 truncate">@{p.username || 'explorer'}</p>
              </div>
              <span className="text-xs bg-[#E7F3FF] text-[#075CE5] dark:bg-orange-500/20 dark:text-orange-300 px-2 py-0.5 rounded-full font-bold uppercase truncate max-w-full">
                {p.tier || p.role}
              </span>
              <button type="button" aria-label={`View profile: ${p.full_name || p.username || 'Explorer'}`} aria-haspopup="dialog" onClick={() => setSelectedProfile(p)}
                className="absolute inset-0 z-10 w-full h-full rounded-2xl cursor-pointer focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#075CE5] dark:focus-visible:ring-teal-400" />
            </div>
          ))}
        </div>
      </div>

      {/* Dynamic Subtitle Banner per Tab */}
      <div className="text-center py-1">
        <p className="text-xs font-bold tracking-widest uppercase text-[#65676B] dark:text-neutral-400">
          {activeSubTab === 'gossip' && 'SPILL THE TEA FROM YOUR CREW AND MATCHED BESTIES — NO FILTER ZONE'}
          {activeSubTab === 'drift' && 'WANDER AWAY, GET LOST ON PURPOSE, AND VIBE WITH RANDOM LEGENDS'}
          {activeSubTab === 'vibes' && 'YOUR OFFICIAL DOUBLE-MATCHED SQUAD — THE ONES WHO ALREADY CHOSE YOU BACK'}
          {activeSubTab === 'orbit' && 'YOUR GRAVITATIONAL AURA CREW — THE COOL ONES CIRCLING YOUR ENERGY'}
          {activeSubTab === 'echo' && 'TUNING IN — WHO IS LISTENING TO YOUR FREQUENCY'}
          {activeSubTab === 'pulls' && 'INCOMING VIBE MAGNETS — WHO\'S PULLING YOU IN RIGHT NOW?'}
        </p>
      </div>

      {/* 6 Tabs: GOSSIP, DRIFT, VIBES, ORBIT, ECHO, PULLS */}
      <div className="space-y-1.5">
        <div className="flex items-center space-x-2 overflow-x-auto pb-1 scrollbar-none" role="tablist" aria-label="Vibe sections">
          {subTabs.map((tab) => {
            const isActive = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                id={`vibe-tab-${tab.id}`} aria-controls="vibe-section-panel" tabIndex={isActive ? 0 : -1}
                onKeyDown={event => {
                  if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
                  event.preventDefault();
                  const index = subTabs.findIndex(item => item.id === tab.id);
                  const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
                  const step = (event.key === 'ArrowRight' ? 1 : -1) * (rtl ? -1 : 1);
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? subTabs.length - 1 : (index + step + subTabs.length) % subTabs.length;
                  const tabs = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
                  tabs?.[next]?.focus();
                  tabs?.[next]?.click();
                }}
                onClick={() => setActiveSubTab(tab.id as any)}
                className={`px-4 py-2 rounded-xl text-xs font-black tracking-wider whitespace-nowrap transition-all duration-300 flex items-center space-x-1.5 cursor-pointer shrink-0 min-h-6 min-w-6 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400 ${
                  isActive
                    ? `bg-[#E7F3FF] text-[#075CE5] border border-[#0866FF]/30 shadow-sm ${tab.darkActive}`
                    : 'bg-white text-[#65676B] border border-[#DBDBDB] hover:text-[#050505] dark:bg-neutral-900/60 dark:text-neutral-400 dark:border-neutral-800 dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={`w-4 h-4 rounded-full bg-[#0866FF]/15 text-[#075CE5] border border-[#0866FF]/30 text-xs font-bold flex items-center justify-center ${tab.darkBadge}`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Track / Indicator bar under tabs */}
        <div className="flex items-center space-x-2 px-1">
          <span className="text-xs text-[#075CE5] dark:text-teal-500">◀</span>
          <div className="flex-1 h-1.5 rounded-full bg-[#E4E6EB] dark:bg-neutral-900 border border-[#DBDBDB] dark:border-neutral-800 overflow-hidden">
            <div
              className="h-full bg-[#0866FF] dark:bg-gradient-to-r dark:from-teal-500 dark:via-cyan-400 dark:to-teal-400 transition-all duration-300 rounded-full"
              style={{
                width: `${
                  activeSubTab === 'gossip' ? '16%' :
                  activeSubTab === 'drift' ? '33%' :
                  activeSubTab === 'vibes' ? '50%' :
                  activeSubTab === 'orbit' ? '66%' :
                  activeSubTab === 'echo' ? '83%' : '100%'
                }`
              }}
            />
          </div>
          <span className="text-xs text-[#075CE5] dark:text-teal-500">▶</span>
        </div>
      </div>

      <div role="tabpanel" id="vibe-section-panel" aria-labelledby={`vibe-tab-${activeSubTab}`} tabIndex={0} className="space-y-4 focus-visible:outline-2 focus-visible:outline-[#075CE5] dark:focus-visible:outline-teal-400">
      <GossipPanel
        initialComposer={initialComposer}
        setActivePostId={setActivePostId}
        setComments={setComments}
        setPosts={setPosts}
        user={user}
        showToast={showToast}
        posts={posts}
        activeSubTab={activeSubTab}
        setDualCameraOpen={setDualCameraOpen}
        spotMeetups={spotMeetups}
        setSelectedProfile={setSelectedProfile}
      />

      <DriftPanel
        user={user}
        showToast={showToast}
        effectiveUserId={effectiveUserId}
        setCurrentDriftAlias={value => { if (accountRef.current===effectiveUserId) setCurrentDriftAlias(value); }}
        setActiveDriftRoom={value => { if (accountRef.current===effectiveUserId) setActiveDriftRoom(value); }}
        setPendingIdentityRoom={value => { if (accountRef.current===effectiveUserId) setPendingIdentityRoom(value); }}
        activeSubTab={activeSubTab}
        roomSoulCounts={roomSoulCounts}
        driftRooms={driftRooms}
      />

      <ConfirmedVibesPanel
        setDmAuthError={setDmAuthError}
        user={user}
        showToast={showToast}
        setActiveChatUser={setActiveChatUser}
        setChatMessages={setChatMessages}
        activeSubTab={activeSubTab}
        confirmedVibes={confirmedVibes}
        matchingStatus={matching.status}
        setSelectedProfile={setSelectedProfile}
      />

      <OrbitPanel
        user={user}
        setOrbitProfiles={setOrbitProfiles}
        showToast={showToast}
        activeSubTab={activeSubTab}
        orbitProfiles={orbitProfiles}
        setSelectedProfile={setSelectedProfile}
      />

      <EchoPanel
        user={user}
        setOrbitProfiles={setOrbitProfiles}
        showToast={showToast}
        activeSubTab={activeSubTab}
        echoProfiles={echoProfiles}
        setSelectedProfile={setSelectedProfile}
      />

      <PullsPanel
        user={user}
        refreshMatching={matching.refresh}
        showToast={showToast}
        activeSubTab={activeSubTab}
        pendingPulls={pendingPulls}
        matchingStatus={matching.status}
        setSelectedProfile={setSelectedProfile}
      />

      </div>

      <SecureChatModal
        key={(user?.id || "guest") + ":" + (activeChatUser?.id || "")}
        activeChatUser={activeChatUser}
        user={user}
        setChatMessages={setChatMessages}
        chatMessages={chatMessages}
        setDmAuthError={setDmAuthError}
        setActiveChatUser={setActiveChatUser}
        dmAuthError={dmAuthError}
      />

      <CommentsModal
        activePostId={activePostId}
        user={user}
        setComments={setComments}
        comments={comments}
        setActivePostId={setActivePostId}
        dualCameraOpen={dualCameraOpen}
        setDualCameraOpen={setDualCameraOpen}
      />

      {/* User Profile Card Modal */}
      {selectedProfile && (
        <UserProfileCard
          profile={selectedProfile}
          currentUser={user}
          onClose={() => setSelectedProfile(null)}
          onToast={showToast}
          onMessage={(profile) => {
            void handleOpenChat({
              id: profile.id,
              name: profile.full_name,
              handle: profile.username,
              avatar: profile.avatar_url || ''
            });
          }}
        />
      )}

      {/* Full-Screen Drift Room Modal View */}
      {effectiveUserId && driftOwner.current===effectiveUserId && activeDriftRoom && currentDriftAlias?.user_id===effectiveUserId && (
        <DriftRoomView
          key={effectiveUserId}
          room={activeDriftRoom}
          currentUserId={effectiveUserId}
          alias={currentDriftAlias}
          isPlatformAdmin={isPlatformAdmin}
          onLeave={() => setActiveDriftRoom(null)}
          onConfirmedVibeEstablished={() => {
            if (user?.id) void matching.refresh();
            showToast('✨ Double-match Confirmed! Unlocked in VIBES squad.');
          }}
        />
      )}

      {/* Drift Temporary Identity Picker Modal */}
      {effectiveUserId && driftOwner.current===effectiveUserId && pendingIdentityRoom && (
        <DriftIdentityModal
          room={pendingIdentityRoom}
          onConfirm={handleConfirmAliasAndEnter}
          onClose={() => setPendingIdentityRoom(null)}
        />
      )}
    </div>
  );
};

