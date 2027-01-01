import { supabase } from '../../lib/supabase';
import { beginProfileSession, toAuthId } from '../d01_auth';

export type GatheringReminderKind = 'activity' | 'event';
export type GatheringReminder = { enabled: boolean; eligible: boolean };

/** No user/profile ID supplied by a card is authorization. Resolve it against the captured session. */
async function requestReminder(profileId: string, actor: string, kind: GatheringReminderKind, id: string, desired?: boolean): Promise<GatheringReminder> {
  const resolved = await toAuthId(profileId);
  if (resolved !== actor) throw Error('Account changed. Sign in again.');
  const guard = await beginProfileSession(actor);
  try {
    await guard.assertCurrent();
    const { data, error } = desired === undefined
      ? await supabase.rpc('g02_get_reminder', { p_actor: guard.actor, p_kind: kind, p_id: id })
      : await supabase.rpc('g02_set_reminder', { p_actor: guard.actor, p_kind: kind, p_id: id, p_enabled: desired });
    await guard.assertCurrent();
    if (error || !data || typeof data.enabled !== 'boolean' || typeof data.eligible !== 'boolean') {
      throw Error('Reminder unavailable.');
    }
    return { enabled: data.enabled, eligible: data.eligible };
  } finally { guard.dispose(); }
}

export function fetchGatheringReminder(profileId: string, actor: string, kind: GatheringReminderKind, id: string) {
  return requestReminder(profileId, actor, kind, id);
}

export function setGatheringReminder(profileId: string, actor: string, kind: GatheringReminderKind, id: string, desired: boolean) {
  return requestReminder(profileId, actor, kind, id, desired);
}
