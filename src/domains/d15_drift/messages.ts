import { supabase } from '@/lib/supabase';
import { resolveDriftMedia } from './media';
import type { DriftMessage } from './types';

export async function fetchRoomMessages(roomId: string): Promise<DriftMessage[]> {
  const { data, error } = await supabase.rpc('rpc_drift_read', { p_kind: 'messages', p_room: roomId });
  return error || !data ? [] : resolveDriftMedia(data as DriftMessage[]);
}

export async function sendRoomMessage(payload: {
  roomId: string;
  aliasId?: string;
  aliasHandle: string;
  avatarColor?: string;
  senderUserId: string;
  gender?: 'M' | 'F' | null;
  content: string | null;
  mediaUrl?: string | null;
  mediaType?: 'photo' | 'voice' | null;
  voiceDuration?: number | null;
  replyToId?: string | null;
  replyToHandle?: string | null;
  replyToSnippet?: string | null;
}): Promise<{ success: boolean; message?: DriftMessage; error?: string }> {
  try {
    const { data, error } = await supabase.rpc('rpc_drift_write', { p_action: 'message', p_data: {
      room_id: payload.roomId, expected_actor: payload.senderUserId, content: payload.content, media_url: payload.mediaUrl,
      media_type: payload.mediaType, voice_duration: payload.voiceDuration, reply_to_id: payload.replyToId,
      reply_to_handle: payload.replyToHandle, reply_to_snippet: payload.replyToSnippet
    } });
    return error || !data ? { success: false, error: error?.message || 'Message unavailable' } :
      { success: true, message: (await resolveDriftMedia([data as DriftMessage]))[0] };
  } catch (err) { return { success: false, error: err instanceof Error ? err.message : 'Failed to send message' }; }
}
export async function toggleMessageReaction(messageId: string, aliasHandle: string, emoji: string, expectedActor?: string): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('rpc_drift_write', { p_action: 'reaction', p_data: { message_id: messageId, alias_handle: aliasHandle, emoji, expected_actor: expectedActor } });
  return error || typeof data !== 'boolean' ? null : data;
}
export async function deleteRoomMessage(messageId: string, expectedActor?: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('rpc_drift_write', { p_action: 'delete_message', p_data: { id: messageId, expected_actor: expectedActor } });
  return !error && data === true;
}
