import { supabase } from '@/lib/supabase';
import { resolveDriftMedia } from './media';
import type { DriftPrivateThread, DriftPrivateMessage, DriftRevealRequest } from './types';

// Private Drift Conversations (1:1 Anonymous Chat with 3-Hour Expiry)
export async function createOrGetPrivateThread(payload: {
  roomId?: string;
  user1Id: string;
  alias1Handle: string;
  user2Id: string;
  alias2Handle: string;
}): Promise<{ success: boolean; thread?: DriftPrivateThread; error?: string }> {
  if (payload.user1Id === payload.user2Id) {
    return { success: false, error: 'Cannot start a private Drift with yourself.' };
  }

  try {
    const { data, error } = await supabase.rpc('rpc_open_drift_thread', {
      p_room_id: payload.roomId ?? null, p_peer_id: payload.user2Id,
      p_my_handle: payload.alias1Handle, p_peer_handle: payload.alias2Handle
    });
    if (error || !data) return { success: false, error: error?.message || 'Private Drift unavailable' };
    return { success: true, thread: data as DriftPrivateThread };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to start private Drift' };
  }
}

export async function fetchPrivateThreadById(threadId: string): Promise<DriftPrivateThread | null> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'threads', p_thread: threadId });
  return error ? null : data?.[0] ?? null;
}
export async function fetchUserPrivateThreads(_userId: string): Promise<DriftPrivateThread[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'threads' });
  return error || !data ? [] : data as DriftPrivateThread[];
}
export async function fetchPrivateMessages(threadId: string): Promise<DriftPrivateMessage[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'private_messages', p_thread: threadId });
  return error || !data ? [] : resolveDriftMedia(data as DriftPrivateMessage[]);
}
export async function sendPrivateMessage(payload: {
  threadId: string;
  senderUserId: string;
  senderAliasHandle: string;
  content: string | null;
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'voice' | null;
  voiceDuration?: number | null;
}): Promise<{ success: boolean; message?: DriftPrivateMessage; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('rpc_drift_write', { p_action: 'private_message', p_data: {
      thread_id: payload.threadId, expected_actor: payload.senderUserId, content: payload.content, media_url: payload.mediaUrl,
      media_type: payload.mediaType, voice_duration: payload.voiceDuration
    } });
    return error || !data ? { success: false, error: error?.message || 'Private Drift unavailable' } :
      { success: true, message: (await resolveDriftMedia([data as DriftPrivateMessage]))[0] };
  } catch (err) { return { success: false, error: err instanceof Error ? err.message : 'Failed to send message' }; }
}
export async function fetchRevealRequest(threadId: string): Promise<DriftRevealRequest[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'reveals', p_thread: threadId });
  return error || !data ? [] : data as DriftRevealRequest[];
}
export async function requestVibeReveal(
  threadId: string,
  _requesterUserId: string,
  _targetUserId: string
): Promise<{ success: boolean; mutualAccepted?: boolean; error?: string }> {
  // The server knows who is asking and only unlocks when both sides asked.
  const { data, error } = await supabase.rpc('rpc_request_drift_reveal', { p_thread_id: threadId });
  if (error || !data?.success) {
    return { success: false, error: error?.message || data?.error || 'Failed to request reveal' };
  }
  return { success: true, mutualAccepted: Boolean(data.mutual) };
}
