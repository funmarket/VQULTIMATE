import type { DmAttachment } from '../d14_messaging';
export type ReportSubjectType = 'profile' | 'post' | 'comment' | 'direct_message' | 'drift_message'
  | 'gathering_message' | 'drift_private_message' | 'drift_person' | 'meetup' | 'flash' | 'event' | 'trail' | 'place' | 'community';
export interface ReportSubject { type: ReportSubjectType; id: string }
/** `label` is the name shown on screen. In Drift that is the alias, so a block never reveals a profile. */
export interface SafetyPerson { id: string; label: string }

export const REPORT_REASONS = ['harassment', 'hate', 'sexual', 'violence', 'self_harm', 'minor', 'spam', 'scam', 'other'] as const;
export type ReportReason = typeof REPORT_REASONS[number];
export const PLACE_REPORT_REASONS = ['closed', 'wrong_location', 'wrong_details', 'not_real'] as const;
export type PlaceReportReason = typeof PLACE_REPORT_REASONS[number];

/** Names of translated messages under `safety.errors`. */
export type SafetyError = 'signIn' | 'gone' | 'limit' | 'under18' | 'invalidDate' | 'administrator' | 'failed';
export type SafetyResult = { success: true } | { success: false; error: SafetyError };

export interface AccountStatus { adult: boolean; suspendedUntil: string | null }
export interface HiddenPerson { key: string; label: string; kind: 'block' | 'mute' }
export interface ModerationItem {
  subject: { type: string; id: string };
  authorHandle: string | null;
  canSuspend: boolean;
  suspendedUntil: string | null;
  reasons: string[];
  details: string[];
  text: string;
  mediaUrl: string | null;
  dmAttachment?: DmAttachment;
  reportCount: number;
  firstReportedAt: string;
}
export interface SuspendedAccount { id: string; handle: string | null; until: string; note: string | null }
