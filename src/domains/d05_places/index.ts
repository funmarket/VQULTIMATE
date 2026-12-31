export * from './types';
export * from './api';
export * from './searchHistory';
export * from './matchEngine';
export * from './promotions';
export * from './validations';
export * from './gamification';
export {
  MAX_PRESENCE_METERS,
  checkPlaceProximity,
  hasUserScannedReceiptRecently,
  recordReceiptScanCooldown,
  computeExplorationTier,
  computeCategoryBadges,
  getUserExplorationStatus,
  fetchUserProfileCheckinStats,
  processLiveCheckReceiptVerification,
} from './presenceVerifier';
export type {
  PresenceCheckResult,
  LiveCheckReceiptResult,
  UserExplorationStatus,
} from './presenceVerifier';
export * from './karma';
export * from './resolver';
export * from './publish';
export * from './openingHours';
export * from './freshness';
export * from './category';
export * from './ratings';
export * from './checkins';

export * from './stats';
