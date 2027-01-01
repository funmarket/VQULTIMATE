import React, { useState, useEffect, useRef } from 'react';
import type { VibePlace } from '../domains/d05_places';
import type { PlaceMeetup } from '../domains/d10_activities';
import { askForAccount,type UserProfile } from '../domains/d01_auth';
import { PromoteBusinessModal } from './PromoteBusinessModal';
import { VibeValidateModal } from './VibeValidateModal';
import { CreateMeetupModal } from './CreateMeetupModal';
import { InfoTab } from './placeDetail/InfoTab';
import { MayorTab } from './placeDetail/MayorTab';
import {EventDirectory} from './events/OfficialEventsPanel';
import { MeetupsTab } from './placeDetail/MeetupsTab';
import { PlaceHero, PlaceTitle } from './placeDetail/PlaceHero';
import { PlaceTabs, type PlaceTab } from './placeDetail/PlaceTabs';
import { usePlaceDetail } from './placeDetail/usePlaceDetail';

export interface PlaceDetailModalProps {
  place: VibePlace;
  user: UserProfile|null;
  onClose: () => void;
  onViewMap?: (place: VibePlace) => void;
}

export const PlaceDetailModal: React.FC<PlaceDetailModalProps> = ({
  place,
  user,
  onClose,
  onViewMap
}) => {
  const detail = usePlaceDetail(place, user);
  const [activeTab, setActiveTab] = useState<PlaceTab>('info');

  // Sub-modals
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [showValidateModal, setShowValidateModal] = useState(false);
  const [showCreateMeetupModal, setShowCreateMeetupModal] = useState(false);
  const pendingOpenPromoteRef = useRef(false);

  // Auto-open Promote modal if user just signed in following a promote click
  useEffect(() => {
    if (user && pendingOpenPromoteRef.current) {
      pendingOpenPromoteRef.current = false;
      setShowPromoteModal(true);
    }
  }, [user]);

  const handlePromoteClick = () => {
    if (!user) {
      pendingOpenPromoteRef.current = true;
      askForAccount();
      return;
    }
    setShowPromoteModal(true);
  };

  const handleVibeValidateClick = () => {
    if (!user) {
      askForAccount();
      return;
    }
    setShowValidateModal(true);
  };

  const handleViewMapClick = () => {
    if (onViewMap) {
      onViewMap(place);
    } else {
      onClose();
    }
  };

  const handleMeetupCreated = (newMeetup: PlaceMeetup) => {
    detail.addMeetup(newMeetup);
    setActiveTab('meetups');
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${place.title} details`}
        className="fixed inset-0 z-50 bg-black/50 dark:bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      >
        <div className="relative w-full max-w-md bg-white dark:bg-[#0d111a] border border-[#DBDBDB] dark:border-neutral-800 border-t-4 border-t-[#0866FF] dark:border-t-amber-400 rounded-[28px] overflow-hidden shadow-2xl text-[#050505] dark:text-white my-auto max-h-[92vh] flex flex-col">
          {/* Scrollable Container */}
          <div className="overflow-y-auto overflow-x-hidden flex-1 overscroll-contain">
            <PlaceHero place={place} promoted={detail.isActivelyPromoted} onClose={onClose} />
            <div className="p-5 sm:p-6 space-y-4">
              <PlaceTitle place={place} />
              <PlaceTabs activeTab={activeTab} meetupCount={detail.meetups.length} meetupHasMore={detail.meetupHasMore} onChange={setActiveTab} />
              {activeTab === 'info' && (
                <InfoTab key={place.id}
                  detail={detail}
                  user={user}
                  onClose={onClose}
                  onViewMap={handleViewMapClick}
                  onPromote={handlePromoteClick}
                  onValidate={handleVibeValidateClick}
                />
              )}
              {activeTab === 'mayor' && <MayorTab key={place.id} place={place} user={user} checkins={detail.checkins} onClose={onClose} />}
              {activeTab === 'events' && <EventDirectory key={place.id+'-'+(user?.id||'guest')} user={user} placeId={place.id}/>}
              {activeTab === 'meetups' && (
                <MeetupsTab
                  place={place}
                  user={user}
                  meetups={detail.meetups}
                  meetupStatus={detail.meetupStatus}
                  onHost={() => setShowCreateMeetupModal(true)}
                  onRsvp={detail.handleRsvp}
                  rsvpPending={detail.rsvpPending}
                  rsvpError={detail.rsvpError}
                  hasMore={detail.meetupHasMore} loadingMore={detail.meetupLoadingMore} onLoadMore={detail.loadMoreMeetups}
                  onClose={onClose}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Sub-modals */}
      {showPromoteModal && (
        <PromoteBusinessModal
          isOpen={showPromoteModal}
          onClose={() => setShowPromoteModal(false)}
          place={place}
          user={user}
          onSuccess={(promo: any) => detail.setPromotion(promo)}
        />
      )}

      {showValidateModal && (
        <VibeValidateModal key={JSON.stringify([place.id,user?.id])}
          isOpen={showValidateModal}
          onClose={() => setShowValidateModal(false)}
          place={place}
          user={user}
          onValidated={detail.handleValidationSuccess}
        />
      )}

      {showCreateMeetupModal && (
        <CreateMeetupModal key={JSON.stringify([place.id,user?.id])}
          user={user}
          isOpen={showCreateMeetupModal}
          onClose={() => setShowCreateMeetupModal(false)}
          place={place}
          onCreated={handleMeetupCreated}
        />
      )}
    </>
  );
};
