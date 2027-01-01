import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Navbar } from './components/Navbar';
import { BottomNav, TabType } from './components/BottomNav';
import { HomeTab } from './components/HomeTab';
import { onAccountNeeded, subscribeAuthProfile, UserProfile } from './domains/d01_auth';
import { VibePlace } from './domains/d05_places';
import { usePulsePresence, type CityMapFocus } from './domains/d04_geo_presence';
import { CheckCircle2 } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { useTheme } from './lib/theme';
import { useProfileSettings } from './features/profile/hooks/useProfileSettings';
import { ErrorScreen } from './components/ErrorScreen';
import { AccountPrompt } from './components/AccountPrompt';
import { AccountGate } from './components/safety/AccountGate';
import { onHiddenPeopleChanged } from './domains/d21_safety';
import { useBellCount } from './components/useBellCount';
import { useNotificationInbox } from './domains/d23_notifications';

// Only Home ships in the first load; other tabs and dialogs are fetched when first opened.
const ExploreTab = lazy(() => import('./components/ExploreTab').then(m => ({ default: m.ExploreTab })));
const ShareTab = lazy(() => import('./components/ShareTab').then(m => ({ default: m.ShareTab })));
const VibeTab = lazy(() => import('./components/VibeTab').then(m => ({ default: m.VibeTab })));
const PurseTab = lazy(() => import('./components/PurseTab').then(m => ({ default: m.PurseTab })));
const NotificationModal = lazy(() => import('./components/NotificationModal').then(m => ({ default: m.NotificationModal })));
const ProfileModal = lazy(() => import('./components/ProfileModal').then(m => ({ default: m.ProfileModal })));
const PulseDmModal = lazy(() => import('./components/PulseDmModal').then(m => ({ default: m.PulseDmModal })));
const PlaceDetailModal = lazy(() => import('./components/PlaceDetailModal').then(m => ({ default: m.PlaceDetailModal })));
const AdminModal = lazy(() => import('./components/AdminModal').then(m => ({ default: m.AdminModal })));
const UserProfileCard = lazy(() => import('./components/UserProfileCard').then(m => ({ default: m.UserProfileCard })));

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [cityFocus, setCityFocus] = useState<CityMapFocus | null>(null);
  const pulseParticipation = usePulsePresence(user?.id);
  const navigateTab = (tab: TabType, focus: CityMapFocus | null = null) => {
    setCityFocus(tab === 'explore' ? focus : null);
    setActiveTab(tab);
  };
  const { locale: lang, t } = useProfileSettings();
  const { theme, toggleTheme } = useTheme();
  const themeMode = theme === 'light' ? 'cream' : 'midnight';
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [accountPanel, setAccountPanel] = useState<'login' | 'register' | null>(null);
  const [isAccountPromptOpen, setIsAccountPromptOpen] = useState(false);
  const [isMessagesOpen, setIsMessagesOpen] = useState(false);
  const [messageRecipient, setMessageRecipient] = useState<string | null>(null);
  const [messageTab, setMessageTab] = useState<'feed' | 'requests'>('feed');
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<VibePlace | null>(null);
  const [inspectedProfile, setInspectedProfile] = useState<UserProfile | null>(null);
  const [appToast, setAppToast] = useState<string | null>(null);

  useEffect(() => subscribeAuthProfile(setUser), []);
  useEffect(() => onAccountNeeded(() => setIsAccountPromptOpen(true)), []);
  const notificationInbox = useNotificationInbox(user?.id, isNotificationsOpen);
  const unreadCount = useBellCount(notificationInbox);
  useEffect(() => { if (!isMessagesOpen) void notificationInbox.refresh(); }, [isMessagesOpen, notificationInbox.refresh]);

  const showToast = (msg: string) => {
    setAppToast(msg);
    setTimeout(() => setAppToast(null), 3000);
  };

  useEffect(() => {
    // The reference shell scrolls each tab inside the viewport, not the document.
    if (mainScrollRef.current) mainScrollRef.current.scrollTop = 0;
  }, [activeTab]);

  // After a block or mute, open the current tab again so that every list is loaded afresh.
  const [listsVersion, setListsVersion] = useState(0);
  useEffect(() => onHiddenPeopleChanged(() => {
    setListsVersion(version => version + 1);
    setInspectedProfile(null);
    setIsMessagesOpen(false);
    setMessageRecipient(null);
    showToast(t('safety.changed'));
  }), [t]);

  const closeProfile = () => { setIsProfileOpen(false); setAccountPanel(null); };
  const isRtl = lang === 'ar';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`h-[100dvh] flex flex-col ${
        themeMode === 'cream' ? 'bg-[#F0F2F5] text-[#050505]' : 'bg-neutral-950 text-white'
      } font-sans antialiased selection:bg-[#0866FF] dark:selection:bg-orange-500 selection:text-white overflow-hidden max-w-md mx-auto w-full box-border transition-colors duration-300 relative`}
    >
      {/* Toast Notification Banner */}
      {appToast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-2xl bg-[#0866FF] dark:bg-teal-500 text-white dark:text-neutral-950 font-bold text-xs shadow-2xl flex items-center space-x-2 animate-fadeIn border border-blue-400 dark:border-teal-300">
          <CheckCircle2 className="w-4 h-4" />
          <span>{appToast}</span>
        </div>
      )}

      {/* Top Navbar */}
      <div className="max-w-md mx-auto w-full box-border shrink-0">
        <Navbar
          user={user}
          onOpenNotifications={() => setIsNotificationsOpen(true)}
          onOpenProfile={() => setIsProfileOpen(true)}
          unreadCount={unreadCount}
        />
      </div>

      {user && <AccountGate userId={user.id} onSignedOut={() => setUser(null)} />}

      {/* Main Content Container */}
      <main key={listsVersion} ref={mainScrollRef} className="max-w-md mx-auto px-4 pt-4 w-full box-border flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pb-24">
        <ErrorScreen key={activeTab} area={activeTab} kind="tab">
          {activeTab === 'home' && (
            <HomeTab
              user={user}
              onNavigateTab={navigateTab}
              pulseParticipation={pulseParticipation}
              onSelectPlace={(place) => setSelectedPlace(place)}
              onInspectUser={(profile) => setInspectedProfile(profile)}
            />
          )}
          <Suspense fallback={<div role="status" className="py-16 text-center text-xs text-[#65676B] dark:text-neutral-400">Loading…</div>}>
            {activeTab === 'explore' && (
              <ExploreTab
                user={user}
                cityFocus={cityFocus}
                onClearCityFocus={() => setCityFocus(null)}
                onSelectPlace={(place) => setSelectedPlace(place)}
              />
            )}
            {activeTab === 'share' && (
              <ShareTab
                user={user}
                onPostSuccess={() => navigateTab('vibe')}
                onActivityCreated={() => navigateTab('home')}
                onEventCreated={() => navigateTab('home')}
              />
            )}
            {activeTab === 'vibe' && <VibeTab key={user?.id || "guest"} user={user} onNavigateShare={() => navigateTab('share')} />}
            {activeTab === 'purse' && <PurseTab user={user} />}
          </Suspense>
        </ErrorScreen>
      </main>

      {/* Bottom Four-Tab Navigation */}
      <BottomNav activeTab={activeTab} onChangeTab={navigateTab} scrollContainerRef={mainScrollRef} />

      {/* Modals: one boundary each, so loading one never hides another */}
      <ErrorScreen area="notifications" kind="window" onClose={() => setIsNotificationsOpen(false)}>
      <Suspense fallback={null}>
        {isNotificationsOpen && (
          <NotificationModal
            key={notificationInbox.sessionKey}
            inbox={notificationInbox}
            onClose={() => setIsNotificationsOpen(false)}
            onOpenRequests={() => {
              setIsNotificationsOpen(false);
              setMessageRecipient(null);
              setMessageTab('requests');
              setIsMessagesOpen(true);
            }}
          />
        )}
      </Suspense>
      </ErrorScreen>

      <ErrorScreen area="messages" kind="window" onClose={() => { setIsMessagesOpen(false); setMessageRecipient(null); setMessageTab('feed'); }}>
      <Suspense fallback={null}>
        {isMessagesOpen && (
          <PulseDmModal key={user?.id || "guest"} user={user} initialRecipient={messageRecipient} initialTab={messageTab} onClose={() => { setIsMessagesOpen(false); setMessageRecipient(null); setMessageTab('feed'); }} />
        )}
      </Suspense>
      </ErrorScreen>

      <ErrorScreen area="admin" kind="window" onClose={() => setIsAdminOpen(false)}>
      <Suspense fallback={null}>
        {isAdminOpen && (
          <AdminModal onClose={() => setIsAdminOpen(false)} />
        )}
      </Suspense>
      </ErrorScreen>

      <ErrorScreen area="place" kind="window" onClose={() => setSelectedPlace(null)}>
      <Suspense fallback={null}>
        {selectedPlace && (
          <PlaceDetailModal
            user={user}
            place={selectedPlace}
            onClose={() => setSelectedPlace(null)}
            onViewMap={() => {
              setSelectedPlace(null);
              navigateTab('explore');
            }}
          />
        )}
      </Suspense>
      </ErrorScreen>

      <ErrorScreen area="person" kind="window" onClose={() => setInspectedProfile(null)}>
      <Suspense fallback={null}>
        {inspectedProfile && (
          <UserProfileCard
            profile={inspectedProfile}
            currentUser={user}
            onClose={() => setInspectedProfile(null)}
            onToast={showToast}
            onMessage={(profile) => {
              setInspectedProfile(null);
              setMessageRecipient(profile.id);
              setIsMessagesOpen(true);
            }}
          />
        )}
      </Suspense>
      </ErrorScreen>

      {/* Last, so that it opens above a place, person or trail the visitor was looking at */}
      <ErrorScreen area="profile" kind="window" onClose={closeProfile}>
      <Suspense fallback={null}>
        <AnimatePresence>
          {isProfileOpen && (
            <ProfileModal
              key="reference-profile-sidebar"
              user={user}
              initialPanel={accountPanel}
              onClose={closeProfile}
              onUserSwitch={setUser}
              themeMode={themeMode}
              onToggleTheme={toggleTheme}
              onOpenAdmin={() => setIsAdminOpen(true)}
              onOpenNotifications={() => setIsNotificationsOpen(true)}
              unreadNotificationsCount={unreadCount}
              onOpenMessages={() => { setMessageRecipient(null); setIsMessagesOpen(true); }}
              onOpenPurse={() => navigateTab('purse')}
              onNavigateHome={() => navigateTab('home')}
            />
          )}
        </AnimatePresence>
      </Suspense>
      </ErrorScreen>

      {isAccountPromptOpen && !user && (
        <AccountPrompt
          onClose={() => setIsAccountPromptOpen(false)}
          onChoose={panel => { setIsAccountPromptOpen(false); setAccountPanel(panel); setIsProfileOpen(true); }}
        />
      )}
    </div>
  );
}
