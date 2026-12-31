import { supabase } from '@/lib/supabase';
import { ConnectionPull, ConfirmedVibe, MatchingSnapshot, PullActionResult, PullPairState } from './types';

const unavailable = 'Connection could not be saved. Please try again.';

export async function sendConnectionPull(
  senderId: string, recipientId: string, reason?: string
): Promise<PullActionResult> {
  if (!senderId) return { success: false, error: 'Guests must authenticate before protected social actions.' };
  if (senderId === recipientId) return { success: false, error: 'Users cannot PULL themselves.' };
  try {
    const { data, error } = await supabase.rpc('rpc_send_connection_pull', {
      p_sender: senderId, p_recipient: recipientId,
      p_reason: reason || 'Sent connection Pull to expand mutual district orbit.'
    });
    if (error || !data) return { success: false, error: error?.message || unavailable };
    return data as PullActionResult;
  } catch { return { success: false, error: unavailable }; }
}

async function answerPull(pullId: string, accept: boolean, recipientId: string): Promise<PullActionResult> {
  if (!recipientId) return { success: false, error: 'Sign in to answer a Pull.' };
  try {
    const invoke = () => supabase.rpc('rpc_respond_connection_pull', {
      p_pull_id: pullId, p_accept: accept, p_recipient: recipientId,
    });
    let response = await invoke();
    // A lost transport response can hide a committed decision. Reconcile once with
    // the exact same recipient/id/intent; the canonical RPC returns the saved result.
    if (response.error && response.status === 0) response = await invoke();
    const { data, error } = response;
    if (error || !data?.success || !data.pull || (accept && !data.vibeId)) {
      return { success: false, error: error?.message || unavailable };
    }
    return data as PullActionResult;
  } catch { return { success: false, error: unavailable }; }
}

export const acceptConnectionPull = (pullId: string, recipientId: string) => answerPull(pullId, true, recipientId);
export const passConnectionPull = (pullId: string, recipientId: string) => answerPull(pullId, false, recipientId);

export async function fetchMatchingSnapshot(profileId: string): Promise<MatchingSnapshot | null> {
  if (!profileId) return null;
  try {
    const { data, error } = await supabase.rpc('rpc_matching_snapshot', { p_profile: profileId });
    if (error || !Array.isArray(data?.pending) || !Array.isArray(data?.vibes)) return null;
    return data as MatchingSnapshot;
  } catch { return null; }
}
export async function fetchPendingPulls(userId: string): Promise<ConnectionPull[]> {
  return (await fetchMatchingSnapshot(userId))?.pending ?? [];
}
export async function fetchConfirmedVibes(userId: string): Promise<ConfirmedVibe[]> {
  return (await fetchMatchingSnapshot(userId))?.vibes ?? [];
}
export async function fetchPullPairState(userId: string, otherId: string): Promise<PullPairState> {
  if (!userId || !otherId) return 'unavailable';
  try {
    const { data, error } = await supabase.rpc('rpc_matching_pair', { p_profile: userId, p_other: otherId });
    if (error || !['none','pending_sent','pending_received','confirmed','accepted','passed','cancelled','unavailable'].includes(data)) return 'unavailable';
    return data as PullPairState;
  } catch { return 'unavailable'; }
}
export async function checkHasConfirmedVibe(user1Id: string, user2Id: string): Promise<boolean> {
  return await fetchPullPairState(user1Id, user2Id) === 'confirmed';
}
