import { supabase } from '@/lib/supabase';
import { checkFollowState, FollowState } from '../d03_social_graph';
import { DirectMessage, DmAuthorizationResult, SendMessageResult } from './types';

export const DM_LOCKED_NOTE = 'A one-way ECHO is not enough. You can message each other once you both ECHO each other.';
export const DM_LOAD_ERROR = "Couldn't check";

export function dmLockedReason(followState: FollowState | null | undefined, loadError?: boolean): string {
  if (loadError || followState == null) return DM_LOAD_ERROR;
  if (followState === 'i_echo') return 'Waiting for their ECHO back';
  if (followState === 'they_echo') return 'ECHO Back';
  return DM_LOCKED_NOTE;
}

function isRowSecurityRefusal(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  // safety.guard_write also raises 42501 for blocks, suspension and the 18+ check.
  return /row-level security|violates row-level security policy/i.test(error.message || '');
}

export async function checkDmAuthorization(senderId: string, recipientId: string): Promise<DmAuthorizationResult> {
  if (!senderId) {
    return { authorized: false, reason: 'Guests must authenticate before starting conversations.' };
  }
  if (senderId === recipientId) {
    return { authorized: false, reason: 'Cannot message yourself.' };
  }

  const follow = await checkFollowState(senderId, recipientId);
  if (follow.error || follow.state == null) {
    return { authorized: false, reason: DM_LOAD_ERROR, followState: null, loadError: true };
  }
  if (follow.state === 'mutual') {
    return { authorized: true, followState: 'mutual' };
  }
  return {
    authorized: false,
    reason: dmLockedReason(follow.state),
    followState: follow.state
  };
}

export async function sendDirectMessage(
  senderId: string,
  recipientId: string,
  content: string
): Promise<SendMessageResult> {
  const authCheck = await checkDmAuthorization(senderId, recipientId);
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.reason };
  }

  const newMessage: DirectMessage = {
    id: 'dm_' + crypto.randomUUID(),
    sender_id: senderId,
    recipient_id: recipientId,
    content,
    read: false,
    created_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('direct_messages')
    .insert([newMessage])
    .select()
    .single();

  if (error || !data) {
    console.warn('Supabase sendDirectMessage warning:', error);
    if (isRowSecurityRefusal(error)) {
      const locked = await checkDmAuthorization(senderId, recipientId);
      return { success: false, error: locked.reason || DM_LOCKED_NOTE };
    }
    if (error?.message) {
      return { success: false, error: error.message };
    }
    return { success: false, error: 'Message was not sent. Please try again.' };
  }
  return { success: true, message: data as DirectMessage };
}

export async function fetchDirectMessages(user1Id: string, user2Id: string): Promise<DirectMessage[]> {
  let remoteMessages: DirectMessage[] = [];
  try {
    const { data, error } = await supabase
      .from('direct_messages')
      .select('*')
      .or(`and(sender_id.eq.${user1Id},recipient_id.eq.${user2Id}),and(sender_id.eq.${user2Id},recipient_id.eq.${user1Id})`)
      .order('created_at', { ascending: false })
      .limit(200);

    if (!error && data) {
      remoteMessages = (data as DirectMessage[]).reverse();
    }
  } catch (err) {
    console.warn('Error fetching direct messages from Supabase:', err);
  }

  return remoteMessages;
}

export async function fetchAllUserDirectMessages(userId: string): Promise<DirectMessage[]> {
  let remoteMessages: DirectMessage[] = [];
  try {
    const targetId = userId || 'guest';
    const { data, error } = await supabase
      .from('direct_messages')
      .select('*')
      .or(`sender_id.eq.${targetId},recipient_id.eq.${targetId}`)
      .order('created_at', { ascending: false })
      .limit(300);

    if (!error && data) {
      remoteMessages = data as DirectMessage[];
    }
  } catch (err) {
    console.warn('Error fetching all DMs from Supabase:', err);
  }

  return remoteMessages;
}
