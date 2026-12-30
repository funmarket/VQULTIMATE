import { useEffect, useState } from 'react';
import {
  fetchPlaceCheckinsCount,
  fetchPlaceValidations,
  fetchPromotionForPlace,
  getActivePlacePromotion,
  type PlacePromotion,
  type PlaceValidationSummary,
  type VibePlace
} from '../../domains/d05_places';
import { fetchMeetupsByPlaceId, subscribeToMeetupUpdates, toggleMeetupRsvp, type PlaceMeetup } from '../../domains/d10_activities';
import type { UserProfile } from '../../domains/d01_auth';

export type PlaceDetail = ReturnType<typeof usePlaceDetail>;

/** Everything the place details screen reads about one place, kept up to date. */
export function usePlaceDetail(place: VibePlace, user: UserProfile | null) {
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [freshnessVersion, setFreshnessVersion] = useState(0);
  const [promotion, setPromotion] = useState<PlacePromotion | null>(null);
  const [validationSummary, setValidationSummary] = useState<PlaceValidationSummary>({
    averageConfidence: null,
    count: 0,
    baselineConfidence: Math.round((place.rating ?? 4.0) * 20)
  });
  const [placeMeetups, setPlaceMeetups] = useState<PlaceMeetup[]>([]);
  const [realCheckinsCount, setRealCheckinsCount] = useState<number>(place.checkins_count ?? 0);

  // Load real promotions, validations, meetups, and checkins
  useEffect(() => {
    let mounted = true;

    async function loadPlaceData() {
      try {
        const [promo, valSummary, meetups, checkins] = await Promise.all([
          fetchPromotionForPlace(place.id),
          fetchPlaceValidations(place.id, place.rating),
          fetchMeetupsByPlaceId(place.id),
          fetchPlaceCheckinsCount(place.id)
        ]);

        if (mounted) {
          setPromotion(promo);
          setValidationSummary(valSummary);
          setPlaceMeetups(meetups);
          setRealCheckinsCount(checkins);
        }
      } catch (err) {
        console.warn('Error loading dynamic place data:', err);
      }
    }

    loadPlaceData();

    // Subscribe to cross-feed meetup updates
    const unsubscribe = subscribeToMeetupUpdates(() => {
      fetchMeetupsByPlaceId(place.id).then(m => {
        if (mounted) setPlaceMeetups(m);
      });
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [place.id, place.rating]);

  // Strict Mutual Exclusivity: Only true if a user has funded a real VQ reward pool
  const activePromotion = getActivePlacePromotion(place.id) || promotion;
  const rewardPerCheckin = activePromotion?.reward_per_checkin ?? (place.is_promoted ? place.vq_reward : undefined);
  const remainingPool = activePromotion?.remaining_vq_pool ?? place.promotion_pool ?? 0;
  const isActivelyPromoted = Boolean(
    activePromotion &&
    rewardPerCheckin &&
    rewardPerCheckin > 0 &&
    remainingPool >= rewardPerCheckin
  );

  const handleRsvp = async (meetupId: string) => {
    const userId = user?.id || 'usr_anonymous';
    const res = await toggleMeetupRsvp(meetupId, userId);
    if (res.success) {
      const updated = await fetchMeetupsByPlaceId(place.id);
      setPlaceMeetups(updated);
    }
  };

  const handleValidationSuccess = (newAvg: number | null, newCount: number) => {
    setValidationSummary(prev => ({
      ...prev,
      averageConfidence: newAvg,
      count: newCount
    }));
    setIsCheckedIn(true);
    setFreshnessVersion(version => version + 1);
    void fetchPlaceCheckinsCount(place.id).then(setRealCheckinsCount);
    void fetchPromotionForPlace(place.id).then(setPromotion);
  };

  const addMeetup = (newMeetup: PlaceMeetup) => setPlaceMeetups([newMeetup, ...placeMeetups]);

  return {
    place,
    isCheckedIn,
    freshnessVersion,
    isActivelyPromoted,
    rewardPerCheckin,
    remainingPool,
    checkins: realCheckinsCount,
    confidence: validationSummary.averageConfidence,
    confirmations: validationSummary.count,
    meetups: placeMeetups,
    setPromotion,
    handleRsvp,
    handleValidationSuccess,
    addMeetup
  };
}
