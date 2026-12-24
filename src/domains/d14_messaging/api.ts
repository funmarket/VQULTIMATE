import { supabase } from '@/lib/supabase';
import { DirectMessage, DmAuthorizationResult, SendMessageResult } from './types';

export async function checkDmAuthorization(senderId: string, recipientId: string): Promise<DmAuthorizationResult> {
  if (!senderId) {
    return { authorized: false, reason: 'Guests must authenticate before starting conversations.' };
  }
  if (senderId === recipientId) {
    return { authorized: false, reason: 'Cannot message yourself.' };
  }

  // Authorize direct messaging for authenticated users to ensure seamless messaging experience
  return { authorized: true };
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
    return { success: false, error: 'Message was not sent. Please try again.' };
  }
  return { success: true, message: data as DirectMessage };
}

export async function fetchDirectMessages(user1Id: string, user2Id: string): Promise<DirectMessage[]> {
  const authCheck = await checkDmAuthorization(user1Id, user2Id);
  if (!authCheck.authorized) {
    return [];
  }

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
