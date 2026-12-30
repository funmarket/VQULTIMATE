import { supabase } from '@/lib/supabase';

// Moderation actions (Delete / Report)
export async function logModerationAction(payload: {
  roomId: string;
  actionType: 'delete_message' | 'mute' | 'ban' | 'report';
  targetId: string;
  reason?: string;
  moderatorUserId: string;
}): Promise<void> {
  try {
    await supabase.from('drift_moderation_actions').insert([
      {
        room_id: payload.roomId,
        action_type: payload.actionType,
        target_id: payload.targetId,
        reason: payload.reason,
        moderator_user_id: payload.moderatorUserId,
        created_at: new Date().toISOString()
      }
    ]);
  } catch (err) {
    console.warn('logModerationAction error:', err);
  }
}
