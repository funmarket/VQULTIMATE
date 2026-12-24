import { supabase } from '@/lib/supabase';
import type { DriftMessage } from './types';

// Room Messages (Public Group Chat with 3-Hour Expiry)
export async function fetchRoomMessages(roomId: string): Promise<DriftMessage[]> {
  try {
    const now = new Date().toISOString();
    const { data: msgs, error } = await supabase
      .from('drift_messages')
      .select('*')
      .eq('room_id', roomId)
      .gt('expires_at', now)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error || !msgs) {
      return [];
    }
    msgs.reverse(); // the newest 100, oldest first

    // Fetch reactions for these messages
    const msgIds = msgs.map(m => m.id);
    let reactionsMap: Record<string, Record<string, number>> = {};
    if (msgIds.length > 0) {
      const { data: reactions } = await supabase
        .from('drift_message_reactions')
        .select('*')
        .in('message_id', msgIds);

      if (reactions) {
        reactions.forEach((r: any) => {
          if (!reactionsMap[r.message_id]) reactionsMap[r.message_id] = {};
          reactionsMap[r.message_id][r.emoji] = (reactionsMap[r.message_id][r.emoji] || 0) + 1;
        });
      }
    }

    return msgs.map((m: any) => ({
      ...m,
      reactions: reactionsMap[m.id] || {}
    })) as DriftMessage[];
  } catch (err) {
    console.warn('fetchRoomMessages error:', err);
    return [];
  }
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
    const expiresAt = new Date(Date.now() + 3 * 3600 * 1000).toISOString();
    const insertObj: any = {
      room_id: payload.roomId,
      alias_id: payload.aliasId,
      alias_handle: payload.aliasHandle,
      avatar_color: payload.avatarColor || '#14b8a6',
      sender_user_id: payload.senderUserId,
      content: payload.content,
      media_url: payload.mediaUrl,
      media_type: payload.mediaType,
      voice_duration: payload.voiceDuration,
      reply_to_id: payload.replyToId,
      reply_to_handle: payload.replyToHandle,
      reply_to_snippet: payload.replyToSnippet,
      is_pinned: false,
      created_at: new Date().toISOString(),
      expires_at: expiresAt
    };

    const { data, error } = await supabase
      .from('drift_messages')
      .insert([insertObj])
      .select()
      .single();

    if (error) {
      console.warn('sendRoomMessage error:', error);
      return { success: false, error: error.message };
    }

    return { success: true, message: { ...data, reactions: {} } as DriftMessage };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Failed to send message' };
  }
}

// Message Reactions
export async function toggleMessageReaction(
  messageId: string,
  aliasHandle: string,
  emoji: string
): Promise<boolean | null> {
  try {
    const { data: existing, error } = await supabase
      .from('drift_message_reactions')
      .select('id')
      .eq('message_id', messageId)
      .eq('alias_handle', aliasHandle)
      .eq('emoji', emoji)
      .maybeSingle();

    if (error) return null;

    if (existing) {
      const removed = await supabase.from('drift_message_reactions').delete().eq('id', existing.id);
      return removed.error ? null : false;
    }
    const added = await supabase.from('drift_message_reactions').insert([
      { message_id: messageId, alias_handle: aliasHandle, emoji, created_at: new Date().toISOString() }
    ]);
    return added.error ? null : true;
  } catch (err) {
    console.warn('toggleMessageReaction error:', err);
    return null;
  }
}

export async function deleteRoomMessage(messageId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from('drift_messages').delete().eq('id', messageId);
    if (error) {
      console.warn('deleteRoomMessage error:', error);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('deleteRoomMessage exception:', err);
    return false;
  }
}
