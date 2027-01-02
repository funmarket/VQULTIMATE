import { supabase } from '../../lib/supabase';
import { resolveDriftMedia } from '../d15_drift';
import {clearErasedSuggestionDraft} from '../d11_events';
import {clearErasedCommunityDraft} from '../d16_communities';
import { forgetRequests } from '../../lib/requests';
import type { AccountStatus, HiddenPerson, ModerationItem, PlaceReportReason, ReportReason, ReportSubject, SafetyError, SafetyPerson, SafetyResult, SuspendedAccount } from './types';

const HIDDEN_CHANGED = 'vq_hidden_people_changed';

function errorOf(error: { code?: string }, raised: SafetyError): SafetyError {
  if (error.code === '42501') return 'signIn';
  if (error.code === 'P0002' || error.code === '22P02') return 'gone';
  if (error.code === 'P0001') return raised;
  return 'failed';
}

async function call(name: string, args: Record<string, unknown>, raised: SafetyError = 'failed'): Promise<SafetyResult> {
  const { error } = await supabase.rpc(name, args);
  if (!error) return { success: true };
  console.warn(`${name} failed`, error.code);
  return { success: false, error: errorOf(error, raised) };
}

/** Null means the status could not be read. The database still enforces both rules. */
export async function fetchAccountStatus(): Promise<AccountStatus | null> {
  const { data, error } = await supabase.rpc('rpc_my_account');
  if (error || !data) return null;
  return { adult: Boolean(data.adult), suspendedUntil: data.suspended_until ?? null };
}

export async function confirmAdult(birthDate: string): Promise<SafetyResult> {
  const { error } = await supabase.rpc('rpc_confirm_adult', { p_birth_date: birthDate });
  if (!error) return { success: true };
  return { success: false, error: error.code === '22023' ? 'invalidDate' : errorOf(error, 'under18') };
}

export function reportContent(subject: ReportSubject, reason: ReportReason | PlaceReportReason, details: string): Promise<SafetyResult> {
  return call('rpc_report', { p_type: subject.type, p_id: subject.id, p_reason: reason, p_details: details }, 'limit');
}

/** Tells open screens to load their lists again without (or with) this person. */
export function onHiddenPeopleChanged(listener: () => void): () => void {
  window.addEventListener(HIDDEN_CHANGED, listener);
  return () => window.removeEventListener(HIDDEN_CHANGED, listener);
}

export async function setPersonHidden(person: SafetyPerson, kind: 'block' | 'mute' | null): Promise<SafetyResult> {
  const result = await call('rpc_set_block', { p_person: person.id, p_kind: kind, p_label: person.label });
  if (result.success) {
    forgetRequests('');
    window.dispatchEvent(new Event(HIDDEN_CHANGED));
  }
  return result;
}

/** Null means the list could not be loaded, which is different from an empty list. */
export async function fetchHiddenPeople(): Promise<HiddenPerson[] | null> {
  const { data, error } = await supabase.rpc('rpc_hidden_people');
  if (error || !data) return null;
  return data.map((row: { blocked_key: string; label: string; kind: string }) => ({ key: row.blocked_key, label: row.label, kind: row.kind as HiddenPerson['kind'] }));
}

export async function deleteMyAccount(): Promise<SafetyResult> {
  const {data:auth}=await supabase.auth.getSession();
  const session=auth.session;
  if(!session?.user.id||!session.access_token)return {success:false,error:'signIn'};
  // Bind local cleanup to the same captured bearer used by the deletion service.
  const actor=session.user.id;
  const { data, error } = await supabase.functions.invoke('delete-account', { method: 'POST',headers:{Authorization:'Bearer '+session.access_token} });
  if (!error && data?.deleted === true) {clearErasedSuggestionDraft(actor);clearErasedCommunityDraft(actor);return { success: true };}
  const status = (error as { context?: { status?: number } } | null)?.context?.status;
  return { success: false, error: status === 409 ? 'administrator' : status === 401 ? 'signIn' : 'failed' };
}

export async function fetchModerationQueue(): Promise<ModerationItem[] | null> {
  const { data, error } = await supabase.rpc('rpc_moderation_queue');
  if (error || !data) return null;
  const rows = (data as any[]).map(row => ({ ...row, media_url: ['drift_message','drift_private_message'].includes(row.subject_type) && typeof row.evidence?.image==='string' ? row.evidence.image.replace(/^https:\/\/[^/]+\/storage\/v1\/object\/public\/drift_media\//,'drift-legacy:') : row.evidence?.image }));
  const resolved = await resolveDriftMedia(rows);
  return resolved.map(row => ({
    subject: { type: row.subject_type, id: row.subject_id },
    authorHandle: row.author_handle,
    canSuspend: row.author_can_be_suspended,
    suspendedUntil: row.suspended_until,
    reasons: row.reasons ?? [],
    details: row.details ?? [],
    text: row.evidence?.text ?? '',
    dmAttachment: row.subject_type === 'direct_message' ? row.evidence?.attachment : undefined,
    mediaUrl: typeof row.media_url === 'string' && row.media_url.startsWith('https://') ? row.media_url : null,
    reportCount: Number(row.report_count),
    firstReportedAt: row.first_reported_at,
  }));
}

/** `suspendDays`: null leaves the account alone, 0 is permanent. */
export function moderate(item: ModerationItem, decision: { remove: boolean; suspendDays: number | null; note: string }): Promise<SafetyResult> {
  return call('rpc_moderate', {
    p_type: item.subject.type, p_id: item.subject.id,
    p_remove: decision.remove, p_suspend_days: decision.suspendDays, p_note: decision.note,
  });
}

export async function fetchSuspendedAccounts(): Promise<SuspendedAccount[] | null> {
  const { data, error } = await supabase.rpc('rpc_suspended_accounts');
  if (error || !data) return null;
  return (data as any[]).map(row => ({ id: row.account_id, handle: row.handle, until: row.suspended_until, note: row.note }));
}

export function liftSuspension(accountId: string): Promise<SafetyResult> {
  return call('rpc_lift_suspension', { p_account_id: accountId });
}
