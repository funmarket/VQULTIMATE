import { supabase } from '@/lib/supabase';
import { fetchProfilesByIds } from '../d02_profiles';
import { DirectMessage, DmAuthorizationResult, DmPairState, DmPairStateResult, DmRequest, SendMessageResult } from './types';

export const DM_LOAD_ERROR = "Couldn't check";
export const DM_REQUEST_SENT = 'Message request sent';
export const DM_REQUEST_DECLINED = 'Your message request was declined.';

function isRowSecurityRefusal(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return /row-level security|violates row-level security policy/i.test(error.message || '');
}

function canSendInState(state: DmPairState | null | undefined): boolean {
  return state === 'open' || state === 'request_received' || state === 'declined_received';
}

function readPairState(data: unknown): { state: DmPairState; requestId: string | null; direction: 'incoming' | 'outgoing' | null } {
  if (data && typeof data === 'object' && 'state' in data) {
    const row = data as { state?: DmPairState; request_id?: string | null; direction?: 'incoming' | 'outgoing' | null };
    return {
      state: row.state || 'open',
      requestId: row.request_id || null,
      direction: row.direction || null
    };
  }
  return { state: (data as DmPairState) || 'open', requestId: null, direction: null };
}

export async function fetchDmPairState(otherId: string): Promise<DmPairStateResult> {
  try {
    const { data, error } = await supabase.rpc('rpc_dm_pair_state', { p_other: otherId });
    if (error) return { state: null, requestId: null, direction: null, error: error.message };
    const pair = readPairState(data);
    return pair;
  } catch (err: any) {
    return { state: null, requestId: null, direction: null, error: err?.message || DM_LOAD_ERROR };
  }
}

export async function checkDmAuthorization(senderId: string, recipientId: string): Promise<DmAuthorizationResult> {
  if (!senderId) {
    return { authorized: false, reason: 'Guests must authenticate before starting conversations.' };
  }
  if (senderId === recipientId) {
    return { authorized: false, reason: 'Cannot message yourself.' };
  }

  const pair = await fetchDmPairState(recipientId);
  if (pair.error || !pair.state) {
    return { authorized: false, reason: DM_LOAD_ERROR, state: null, loadError: true };
  }
  if (canSendInState(pair.state)) {
    return { authorized: true, state: pair.state, requestId: pair.requestId };
  }
  return {
    authorized: false,
    state: pair.state,
    requestId: pair.requestId,
    reason: pair.state === 'declined_sent' ? DM_REQUEST_DECLINED : DM_REQUEST_SENT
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
      return { success: false, error: locked.reason || 'Message was not sent. Please try again.' };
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

/** Incoming pending requests for the caller. The RPC returns at most 50 rows. */
export async function fetchIncomingDmRequests(userId: string): Promise<DmRequest[]> {
  const { data, error } = await supabase.rpc('rpc_incoming_dm_requests');
  if (error || !data) throw new Error('Could not load message requests: ' + (error?.message || 'No result'));
  const incoming = data as { id: string; requester_id: string; created_at: string }[];
  if (!incoming.length) return [];

  const profiles = await fetchProfilesByIds(incoming.map(row => row.requester_id));
  const byId = new Map(profiles.map(profile => [profile.id, profile]));
  const previews = await Promise.all(incoming.map(async row => {
    const messages = await fetchDirectMessages(userId, row.requester_id);
    return messages.at(-1)?.content || '';
  }));

  return incoming.map((row, index) => {
    const profile = byId.get(row.requester_id);
    const handle = String(profile?.username || '').replace(/^@/, '');
    return {
      id: row.id,
      requesterId: row.requester_id,
      recipientId: userId,
      status: 'pending',
      preview: previews[index],
      name: profile?.full_name || handle || 'Explorer',
      handle: handle ? '@' + handle : '',
      avatarUrl: profile?.avatar_url || ''
    };
  });
}

export async function countIncomingDmRequests(_userId: string): Promise<number> {
  const { data, error } = await supabase.rpc('rpc_count_incoming_dm_requests');
  if (error) {
    console.warn('Unable to count message requests:', error.message);
    return 0;
  }
  return typeof data === 'number' ? data : 0;
}

export async function respondToDmRequest(requestId: string, accept: boolean): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.rpc('rpc_respond_dm_request', { p_request_id: requestId, p_accept: accept });
  if (error) return { success: false, error: error.message || 'Your answer could not be saved. Please try again.' };
  return { success: true };
}

export async function findPendingDmRequest(_userId: string, otherId: string): Promise<string | null> {
  const pair = await fetchDmPairState(otherId);
  if (pair.state !== 'request_received') return null;
  return pair.requestId;
}
