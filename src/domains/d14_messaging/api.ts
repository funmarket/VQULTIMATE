import { supabase } from '@/lib/supabase';
import { fetchProfilesByIds } from '../d02_profiles';
import { orderDirectMessages, latestDirectConversations } from './timeline';
import { prepareDmAttachment, discardUnattachedDmMedia, dmAttachmentLabel, directMessagePreview } from './attachments';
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
  content: string,
  file?: File | null,
  messageId = 'dm_' + crypto.randomUUID(),
  retry = false
): Promise<SendMessageResult> {
  const readback = async () => supabase.from('direct_messages').select('*').eq('id', messageId).maybeSingle();
  if (retry) {
    const stored = await readback();
    if (stored.error) return { success: false, error: 'Could not verify the previous send. Try again.' };
    if (stored.data) {
      const message = stored.data as DirectMessage;
      if (message.sender_id !== senderId || message.recipient_id !== recipientId) return {success:false,error:'Message identity mismatch.'};
      notifyDmRequestChanged();
      return {success:true,message};
    }
  }
  const authCheck = await checkDmAuthorization(senderId, recipientId);
  if (!authCheck.authorized) {
    return { success: false, error: authCheck.reason };
  }

  let attachment;
  try { if (file) attachment = await prepareDmAttachment(recipientId, messageId, file); }
  catch (error) { return { success: false, error: error instanceof Error ? error.message : 'Attachment upload failed.' }; }
  const newMessage: DirectMessage = {
    id: messageId,
    sender_id: senderId,
    recipient_id: recipientId,
    content: content.trim() || (attachment ? dmAttachmentLabel(attachment.mime) : ''),
    ...(attachment ? { attachment } : {}),
    read: false,
    created_at: new Date().toISOString()
  };

  const { data, error } = await supabase
    .from('direct_messages')
    .insert([newMessage])
    .select()
    .single();

  if (error || !data) {
    const saved = await readback();
    if (!saved.error && saved.data) {
      const message = saved.data as DirectMessage;
      if (message.sender_id === senderId && message.recipient_id === recipientId) {
        if (authCheck.state === 'request_received' || authCheck.state === 'declined_received') notifyDmRequestChanged();
        return { success: true, message };
      }
    }
    // Only a definite rejection permits cleanup. A network failure can have committed.
    if (attachment && !saved.error && !saved.data && error?.code?.match(/^(22|23|42)/)) {
      await discardUnattachedDmMedia(attachment).catch(() => {});
    }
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
  if (authCheck.state === 'request_received' || authCheck.state === 'declined_received') notifyDmRequestChanged();
  return { success: true, message: data as DirectMessage };
}

export const DM_PAGE_SIZE = 100;
type DmCursor = Pick<DirectMessage, 'created_at' | 'id'>;

export async function fetchDmThreadPage(recipientId: string, before?: DmCursor, viewerId?: string): Promise<DirectMessage[]> {
  const { data, error } = await supabase.rpc('rpc_dm_thread_page', {
    p_other: recipientId, p_before_time: before?.created_at || null, p_before_id: before?.id || null, p_limit: DM_PAGE_SIZE
  });
  if (error) {
    // A preview may run before the additive migration. Keep the old authorized text reader
    // usable, but never present a missing schema as working media or realtime.
    if (!viewerId || !['PGRST202','42883'].includes(error.code)) throw new Error(error.message);
    let query = supabase.from('direct_messages').select('*')
      .or(`and(sender_id.eq.${viewerId},recipient_id.eq.${recipientId}),and(sender_id.eq.${recipientId},recipient_id.eq.${viewerId})`).limit(DM_PAGE_SIZE);
    if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
    const legacy = await query.order('created_at', {ascending:false}).order('id', {ascending:false}).limit(DM_PAGE_SIZE);
    if (legacy.error) throw new Error(legacy.error.message);
    return orderDirectMessages((legacy.data || []) as DirectMessage[]);
  }
  return orderDirectMessages((data || []) as DirectMessage[]);
}

export async function fetchDirectMessages(user1Id: string, user2Id: string): Promise<DirectMessage[]> {
  if (!user1Id || !user2Id) return [];
  try { return await fetchDmThreadPage(user2Id,undefined,user1Id); }
  catch (err) {
    console.warn('Error fetching direct messages from Supabase:', err);
    return [];
  }
}

export async function fetchAllUserDirectMessages(userId: string, before?: DmCursor): Promise<DirectMessage[]> {
  if (!userId || userId === 'guest') return [];
  const { data, error } = await supabase.rpc('rpc_dm_inbox', {
    p_before_time: before?.created_at || null, p_before_id: before?.id || null, p_limit: DM_PAGE_SIZE
  });
  if (error) {
    if (!['PGRST202','42883'].includes(error.code)) throw new Error(error.message);
    let query = supabase.from('direct_messages').select('*').or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).limit(300);
    if (before) query = query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
    const legacy = await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(300);
    if (legacy.error) throw new Error(legacy.error.message);
    return latestDirectConversations((legacy.data || []) as DirectMessage[],userId).slice(0,DM_PAGE_SIZE);
  }
  return orderDirectMessages((data || []) as DirectMessage[]).reverse();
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
    return messages.at(-1) ? directMessagePreview(messages.at(-1)!) : '';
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

export async function countIncomingDmRequests(_userId: string, strict = false): Promise<number> {
  const { data, error } = await supabase.rpc('rpc_count_incoming_dm_requests');
  if (strict && (error || typeof data !== 'number')) throw new Error('Message request count unavailable');
  if (error) {
    console.warn('Unable to count message requests:', error.message);
    return 0;
  }
  return typeof data === 'number' ? data : 0;
}

const dmRequestChanges = new Set<() => void>();
function notifyDmRequestChanged() { for (const listener of dmRequestChanges) listener(); }
export function onDmRequestChanged(listener: () => void): () => void {
  dmRequestChanges.add(listener);
  return () => { dmRequestChanges.delete(listener); };
}

export async function respondToDmRequest(requestId: string, accept: boolean): Promise<{ success: boolean; error?: string }> {
  const { error } = await supabase.rpc('rpc_respond_dm_request', { p_request_id: requestId, p_accept: accept });
  if (error) return { success: false, error: error.message || 'Your answer could not be saved. Please try again.' };
  notifyDmRequestChanged();
  return { success: true };
}

export async function findPendingDmRequest(_userId: string, otherId: string): Promise<string | null> {
  const pair = await fetchDmPairState(otherId);
  if (pair.state !== 'request_received') return null;
  return pair.requestId;
}
