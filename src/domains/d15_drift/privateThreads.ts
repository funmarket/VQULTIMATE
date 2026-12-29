import { supabase } from '@/lib/supabase';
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
    const now = new Date().toISOString();
    // Check existing active thread between these two users
    const { data: existing, error } = await supabase
      .from('drift_private_threads')
      .select('*')
      .or(`and(user_1_id.eq.${payload.user1Id},user_2_id.eq.${payload.user2Id}),and(user_1_id.eq.${payload.user2Id},user_2_id.eq.${payload.user1Id})`)
      .gt('expires_at', now)
      .maybeSingle();

    if (!error && existing) {
      return { success: true, thread: existing as DriftPrivateThread };
    }

    // Insert new thread with 3-hour expiry
    const expiresAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
    const { data: created, error: insertErr } = await supabase
      .from('drift_private_threads')
      .insert([
        {
          room_id: payload.roomId,
          alias_1_handle: payload.alias1Handle,
          user_1_id: payload.user1Id,
          alias_2_handle: payload.alias2Handle,
          user_2_id: payload.user2Id,
          status: 'active',
          created_at: now,
          expires_at: expiresAt
        }
      ])
      .select()
      .single();

    if (insertErr) {
      return { success: false, error: insertErr.message };
    }

    return { success: true, thread: created as DriftPrivateThread };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to start private Drift' };
  }
}

export async function fetchPrivateThreadById(threadId: string): Promise<DriftPrivateThread | null> {
  try {
    const { data, error } = await supabase
      .from('drift_private_threads')
      .select('*')
      .eq('id', threadId)
      .maybeSingle();

    if (error) {
      console.warn('fetchPrivateThreadById error:', error);
      return null;
    }
    return data as DriftPrivateThread;
  } catch (err) {
    console.warn('fetchPrivateThreadById exception:', err);
    return null;
  }
}

export async function fetchUserPrivateThreads(userId: string): Promise<DriftPrivateThread[]> {
  try {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('drift_private_threads')
      .select('*')
      .or(`user_1_id.eq.${userId},user_2_id.eq.${userId}`)
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) {
      console.warn('fetchUserPrivateThreads error:', error);
      return [];
    }
    return (data || []) as DriftPrivateThread[];
  } catch (err) {
    console.warn('fetchUserPrivateThreads exception:', err);
    return [];
  }
}

export async function fetchPrivateMessages(threadId: string): Promise<DriftPrivateMessage[]> {
  try {
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('drift_private_messages')
      .select('*')
      .eq('thread_id', threadId)
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && data) {
      return (data as DriftPrivateMessage[]).reverse();
    }
  } catch (err) {
    console.warn('fetchPrivateMessages error:', err);
  }
  return [];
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
    const expiresAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from('drift_private_messages')
      .insert([
        {
          thread_id: payload.threadId,
          sender_user_id: payload.senderUserId,
          sender_alias_handle: payload.senderAliasHandle,
          content: payload.content,
          media_url: payload.mediaUrl,
          media_type: payload.mediaType,
          voice_duration: payload.voiceDuration,
          created_at: new Date().toISOString(),
          expires_at: expiresAt
        }
      ])
      .select()
      .single();

    if (error) {
      return { success: false, error: error.message };
    }
    return { success: true, message: data as DriftPrivateMessage };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to send message' };
  }
}

// Mutual Reveal Vibe Handle Handshake -> D17 Confirmed Vibe. Permanent DMs also require mutual ECHO.
export async function fetchRevealRequest(threadId: string): Promise<DriftRevealRequest[]> {
  try {
    const { data, error } = await supabase
      .from('drift_reveal_requests')
      .select('*')
      .eq('thread_id', threadId)
      .limit(10);

    if (!error && data) return data as DriftRevealRequest[];
  } catch (err) {
    console.warn('fetchRevealRequest error:', err);
  }
  return [];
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
