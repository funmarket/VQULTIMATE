import { acquireHighAccuracyPosition } from '../d04_geo_presence';
/**
 * Waze-Style Community Vibe Validation Domain API
 * Server-authoritative Supabase implementation via place_validations and rpc_submit_checkin_and_validation.
 */

import { supabase } from '@/lib/supabase';

export type ValidationResponse = 'yes' | 'no' | 'abstain';

export interface PlaceValidationSummary {
  averageConfidence: number | null;
  count: number;
  baselineConfidence: number;
}

export interface ProximityValidationPayload {
  placeId: string;
  placeTitle: string;
  placeRating?: number;
  placeCategory?: string;
  placeLat?: number;
  placeLng?: number;
  userId: string;
  userName?: string;
  userAvatar?: string;
  userLat?: number;
  userLng?: number;
  response: ValidationResponse;
  userStreak?: number;
  vibeTags?: string[];
  changeTags?: string[];
  comment?: string;
  receiptPhotoUrl?: string;
}

export interface ProximityValidationResult {
  success: boolean;
  response: ValidationResponse;
  confidenceChange: number;
  newConfidence: number | null;
  newConfirmationsCount: number;
  rewardPoints: number;
  karmaEarned?: number;
  streak: number;
  error?: string;
}

export function getUserValidationStreak(_userId?: string): number {
  return 1;
}

export function saveUserValidationStreak(_userId: string, _streak: number): void {
  // Handled server-side
}

export function calculateValidationRewards(streak: number = 1): {
  multiplier: number;
  yesReward: number;
  noReward: number;
} {
  const boundedStreak = Math.max(1, streak);
  const multiplier = boundedStreak <= 1 ? 1 : Math.min(2, 1 + 0.1 * boundedStreak);
  return { multiplier, yesReward: 0, noReward: 0 };
}

export function hasUserValidatedToday(_placeId: string, _userId: string): boolean {
  return false;
}

/**
 * Latest confidence and number of confirmations for a place. Who confirmed it is not public.
 */
export async function fetchPlaceValidations(
  placeId: string,
  placeRating?: number
): Promise<PlaceValidationSummary> {
  const baselineConfidence = Math.round((placeRating ?? 4.0) * 20);

  if (!placeId) {
    return { averageConfidence: null, count: 0, baselineConfidence };
  }

  const { data, error } = await supabase.rpc('vq_place_stats', { p_place_ids: [placeId] });
  const stats = error ? undefined : data?.[0];
  return {
    averageConfidence: stats?.confidence ?? null,
    count: Number(stats?.confirmations ?? 0),
    baselineConfidence
  };
}

/**
 * Submits ProximityValidator response via rpc_submit_checkin_and_validation.
 */
export async function submitProximityValidation(
  payload: ProximityValidationPayload
): Promise<ProximityValidationResult> {
  const {
    placeId,
    placeRating = 4.0,
    userLat,
    userLng,
    response,
    userStreak = 1,
    vibeTags = [],
    changeTags = [],
    comment,
    receiptPhotoUrl
  } = payload;

  const currentSummary = await fetchPlaceValidations(placeId, placeRating);
  const baselineConfidence = Math.round((placeRating ?? 4.0) * 20);

  if (response === 'abstain') {
    return {
      success: true,
      response: 'abstain',
      confidenceChange: 0,
      newConfidence: currentSummary.averageConfidence,
      newConfirmationsCount: currentSummary.count,
      rewardPoints: 0,
      streak: userStreak
    };
  }

  // Never substitute the venue's own position: that would fake presence.
  let coords = userLat != null && userLng != null ? { latitude: userLat, longitude: userLng } : null;
  if (!coords) {
    try {
      coords = (await acquireHighAccuracyPosition()).coords;
    } catch {
      return {
        success: false,
        response,
        confidenceChange: 0,
        newConfidence: currentSummary.averageConfidence,
        newConfirmationsCount: currentSummary.count,
        rewardPoints: 0,
        streak: userStreak,
        error: 'Turn on location so we can confirm you are at this place.'
      };
    }
  }

  const { data, error } = await supabase.rpc('rpc_submit_checkin_and_validation', {
    p_place_id: placeId,
    p_lat: coords.latitude,
    p_lng: coords.longitude,
    p_verdict: response,
    p_vibe_tags: response === 'yes' ? vibeTags : changeTags,
    p_comment: comment?.trim() || '',
    p_receipt_url: receiptPhotoUrl || null
  });

  if (error) {
    return {
      success: false,
      response,
      confidenceChange: 0,
      newConfidence: currentSummary.averageConfidence,
      newConfirmationsCount: currentSummary.count,
      rewardPoints: 0,
      streak: userStreak,
      error: error.message
    };
  }

  if (!data || !data.success) {
    return {
      success: false,
      response,
      confidenceChange: 0,
      newConfidence: currentSummary.averageConfidence,
      newConfirmationsCount: currentSummary.count,
      rewardPoints: 0,
      streak: userStreak,
      error: data?.error || 'Validation failed.'
    };
  }

  const newConfidence = Number(data.new_confidence ?? baselineConfidence);
  const confidenceChange = Number(data.confidence_delta ?? (response === 'yes' ? 15 : -25));
  const rewardPoints = Number(data.vq_earned ?? 0);
  const newCount = Number(data.confirmations_count ?? currentSummary.count + 1);

  return {
    success: true,
    response,
    confidenceChange,
    newConfidence,
    newConfirmationsCount: newCount,
    rewardPoints,
    karmaEarned: Number(data.karma_earned ?? 0),
    streak: response === 'yes' ? userStreak + 1 : userStreak
  };
}
